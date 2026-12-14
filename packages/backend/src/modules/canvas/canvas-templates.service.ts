import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { instanceToPlain } from 'class-transformer';
import { Prisma } from '../../../generated/prisma/client';
import { formatBRL } from '../content/utils/render-template';
import { MARKETPLACE_LABEL } from '../marketplace/marketplace-messages';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { DESIGN_SELECT } from './canvas-designs.service';
import { collectUploadIds, parseCanvasDocument } from './canvas-document.validator';
import { CanvasUploadsService } from './canvas-uploads.service';
import {
  CANVAS_DESIGN_NOT_FOUND_MESSAGE,
  CANVAS_MAX_TEMPLATES_PER_USER,
  CANVAS_PRODUCT_NOT_FOUND_MESSAGE,
  CANVAS_TEMPLATE_LIMIT_CODE,
  CANVAS_TEMPLATE_NOT_FOUND_MESSAGE,
  CANVAS_TEMPLATE_TEXT_TOO_LONG_CODE,
  CANVAS_TEMPLATE_VARIABLE_MISSING_CODE,
} from './canvas.constants';
import { CanvasDesignResponse } from './dto/canvas-design.dto';
import {
  CanvasTemplatePage,
  CanvasTemplateResponse,
  ListCanvasTemplatesQueryDto,
  SaveAsTemplateDto,
  UseCanvasTemplateDto,
} from './dto/canvas-template.dto';
import { lockCanvasUserData } from './utils/canvas-lock.util';
import {
  resolveTemplateVariables,
  sanitizeVariableValue,
  TemplateVariableValues,
} from './utils/resolve-template-variables';

// Select explícito: userId, isTemplate e thumbnailKey nunca saem na resposta.
const TEMPLATE_SELECT = {
  id: true,
  name: true,
  format: true,
  document: true,
  createdAt: true,
  updatedAt: true,
} as const;

type TemplateDocument = { layers: Array<Record<string, unknown>> } & Record<string, unknown>;

/**
 * Modelos de arte do usuário (BR-CANV-005, BR-CANV-009, BR-CANV-014). Um modelo é uma linha de CanvasDesign com
 * `isTemplate: true`; salvar e usar sempre COPIAM, então editar a arte nunca muda o modelo e usar o modelo nunca o altera.
 */
@Injectable()
export class CanvasTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
    private readonly uploads: CanvasUploadsService,
  ) {}

  /** Copia uma arte do usuário para um modelo novo. A arte continua sendo arte (não conta vaga do plano). */
  async saveAsTemplate(
    userId: string,
    designId: string,
    dto: SaveAsTemplateDto | undefined,
  ): Promise<CanvasTemplateResponse> {
    return this.prisma.$transaction(async (tx) => {
      // Mesma trava de criar arte e apagar upload: o teto de modelos e a posse das imagens não se intercalam.
      // A arte é lida depois da trava, então o que se copia é o que está gravado agora (não uma leitura antiga).
      await lockCanvasUserData(tx, userId);
      const original = await tx.canvasDesign.findFirst({
        where: { id: designId, userId, isTemplate: false },
        select: { name: true, format: true, document: true },
      });
      if (!original) throw new NotFoundException(CANVAS_DESIGN_NOT_FOUND_MESSAGE);
      const total = await tx.canvasDesign.count({ where: { userId, isTemplate: true } });
      if (total >= CANVAS_MAX_TEMPLATES_PER_USER) {
        throw new ConflictException({
          code: CANVAS_TEMPLATE_LIMIT_CODE,
          message: `Limite de ${CANVAS_MAX_TEMPLATES_PER_USER} modelos atingido. Apague um modelo para salvar outro.`,
        });
      }
      await this.uploads.assertOwnedUploadIds(userId, collectUploadIds(original.document), tx);
      const created = await tx.canvasDesign.create({
        data: {
          userId,
          name: dto?.name ?? original.name,
          format: original.format,
          document: original.document as Prisma.InputJsonValue,
          isTemplate: true,
        },
        select: TEMPLATE_SELECT,
      });
      return { ...created, isTemplate: true as const };
    });
  }

  async list(userId: string, query: ListCanvasTemplatesQueryDto): Promise<CanvasTemplatePage> {
    const { page, pageSize, format } = query;
    const where: Prisma.CanvasDesignWhereInput = {
      userId,
      isTemplate: true,
      ...(format ? { format } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.canvasDesign.findMany({
        where,
        select: TEMPLATE_SELECT,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.canvasDesign.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  /**
   * Cria uma arte nova a partir do modelo, trocando as variáveis pelos dados reais do produto (BR-CANV-005).
   * O modelo não é tocado. O texto trocado fica gravado na arte (foto do produto no momento de usar).
   */
  async use(
    userId: string,
    templateId: string,
    dto: UseCanvasTemplateDto,
  ): Promise<CanvasDesignResponse> {
    const template = await this.prisma.canvasDesign.findFirst({
      where: { id: templateId, userId, isTemplate: true },
      select: { name: true, document: true },
    });
    if (!template) throw new NotFoundException(CANVAS_TEMPLATE_NOT_FOUND_MESSAGE);

    // O catálogo é compartilhado: só produto aprovado. O link de afiliado é do próprio usuário (nunca o de outro).
    const product = await this.prisma.product.findFirst({
      where: { id: dto.productId, status: 'APPROVED' },
      select: {
        name: true,
        price: true,
        affiliateLinks: {
          where: { userId },
          orderBy: { createdAt: 'asc' },
          take: 1,
          select: { marketplace: true },
        },
      },
    });
    if (!product) throw new NotFoundException(CANVAS_PRODUCT_NOT_FOUND_MESSAGE);

    const { document, missing, tooLong } = resolveTemplateVariables(
      template.document as TemplateDocument,
      this.variablesOf(product),
    );
    if (missing.length > 0) {
      const names = missing.map((name) => `{{${name}}}`).join(', ');
      throw new BadRequestException({
        code: CANVAS_TEMPLATE_VARIABLE_MISSING_CODE,
        message: `O produto não tem o dado para preencher ${names}. Edite o modelo ou escolha outro produto.`,
        variables: missing,
      });
    }

    if (tooLong.length > 0) {
      throw new BadRequestException({
        code: CANVAS_TEMPLATE_TEXT_TOO_LONG_CODE,
        message:
          'O título do produto não cabe no texto do modelo. Use um modelo com mais espaço ou um produto com título menor.',
        layers: tooLong,
      });
    }

    // O texto trocado passa pelo mesmo contrato do documento (texto puro, limites, 256 KB).
    const parsed = await parseCanvasDocument(document);
    return this.prisma.$transaction(async (tx) => {
      await this.planAccess.assertCanCreateCanvasDesign(userId, tx);
      await this.uploads.assertOwnedUploadIds(userId, collectUploadIds(parsed), tx);
      return tx.canvasDesign.create({
        data: {
          userId,
          name: template.name,
          format: parsed.format,
          document: instanceToPlain(parsed) as Prisma.InputJsonObject,
        },
        select: DESIGN_SELECT,
      });
    });
  }

  /** Apaga um modelo do usuário (libera vaga do teto). Arte comum não é apagada por aqui: 404. */
  async remove(userId: string, templateId: string): Promise<void> {
    const result = await this.prisma.canvasDesign.deleteMany({
      where: { id: templateId, userId, isTemplate: true },
    });
    if (result.count === 0) throw new NotFoundException(CANVAS_TEMPLATE_NOT_FOUND_MESSAGE);
  }

  /** Só dado real: título do produto, preço (maior que zero) e a loja do link de afiliado do usuário. */
  private variablesOf(product: {
    name: string;
    price: number | null;
    affiliateLinks: Array<{ marketplace: keyof typeof MARKETPLACE_LABEL }>;
  }): TemplateVariableValues {
    const values: TemplateVariableValues = {};
    const titulo = sanitizeVariableValue(product.name);
    if (titulo) values.titulo = titulo;
    if (product.price !== null && product.price > 0) {
      values.preco = sanitizeVariableValue(formatBRL(product.price));
    }
    const link = product.affiliateLinks[0];
    const loja = link ? MARKETPLACE_LABEL[link.marketplace] : undefined;
    if (loja) values.loja = sanitizeVariableValue(loja);
    return values;
  }
}
