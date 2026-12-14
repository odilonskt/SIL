import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { instanceToPlain } from 'class-transformer';
import { Prisma } from '../../../generated/prisma/client';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { collectUploadIds, parseCanvasDocument } from './canvas-document.validator';
import { CanvasExportsService } from './canvas-exports.service';
import { CanvasUploadsService } from './canvas-uploads.service';
import { CANVAS_DESIGN_NAME_MAX_LENGTH, CANVAS_DESIGN_NOT_FOUND_MESSAGE } from './canvas.constants';
import { lockCanvasUserData } from './utils/canvas-lock.util';
import {
  CanvasDesignPage,
  CanvasDesignResponse,
  CreateCanvasDesignDto,
  ListCanvasDesignsQueryDto,
  UpdateCanvasDesignDto,
} from './dto/canvas-design.dto';

// Select explícito: userId, isTemplate e thumbnailKey nunca saem na resposta.
export const DESIGN_SELECT = {
  id: true,
  name: true,
  format: true,
  document: true,
  createdAt: true,
  updatedAt: true,
} as const;

// A lista não leva o documento (peso); só GET /:id.
const SUMMARY_SELECT = {
  id: true,
  name: true,
  format: true,
  createdAt: true,
  updatedAt: true,
} as const;

const COPY_PREFIX = 'Cópia de ';

/** Artes do canvas do usuário (BR-CANV-009 ownership, BR-CANV-011 limite). Modelos ficam fora (isTemplate). */
@Injectable()
export class CanvasDesignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
    private readonly uploads: CanvasUploadsService,
    private readonly exports: CanvasExportsService,
  ) {}

  async create(userId: string, dto: CreateCanvasDesignDto): Promise<CanvasDesignResponse> {
    const { document, format } = await this.parse(dto.document);
    return this.prisma.$transaction(async (tx) => {
      await this.planAccess.assertCanCreateCanvasDesign(userId, tx);
      await this.uploads.assertOwnedUploadIds(userId, collectUploadIds(document), tx);
      return tx.canvasDesign.create({
        data: { userId, name: dto.name, format, document },
        select: DESIGN_SELECT,
      });
    });
  }

  async list(userId: string, query: ListCanvasDesignsQueryDto): Promise<CanvasDesignPage> {
    const { page, pageSize, format } = query;
    const where: Prisma.CanvasDesignWhereInput = {
      userId,
      isTemplate: false,
      ...(format ? { format } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.canvasDesign.findMany({
        where,
        select: SUMMARY_SELECT,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.canvasDesign.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async findOne(userId: string, id: string): Promise<CanvasDesignResponse> {
    const design = await this.prisma.canvasDesign.findFirst({
      where: { id, userId, isTemplate: false },
      select: DESIGN_SELECT,
    });
    if (!design) throw notFound();
    return design;
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateCanvasDesignDto,
  ): Promise<CanvasDesignResponse> {
    if (dto.name === undefined && dto.document === undefined) {
      throw new BadRequestException('Informe o nome ou o documento da arte');
    }
    const data: Prisma.CanvasDesignUpdateManyMutationInput = {};
    let uploadIds: string[] | undefined;
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.document !== undefined) {
      const parsed = await this.parse(dto.document);
      uploadIds = collectUploadIds(parsed.document);
      data.document = parsed.document;
      data.format = parsed.format;
    }
    // Com documento novo, a posse dos uploads e a gravação ficam na mesma transação e sob a trava do usuário,
    // que o DELETE de upload também toma: a imagem não some entre a conferência e a gravação.
    const result = await this.prisma.$transaction(async (tx) => {
      if (uploadIds) {
        await lockCanvasUserData(tx, userId);
        await this.uploads.assertOwnedUploadIds(userId, uploadIds, tx);
      }
      return tx.canvasDesign.updateMany({ where: { id, userId, isTemplate: false }, data });
    });
    if (result.count === 0) throw notFound();
    return this.findOne(userId, id);
  }

  async duplicate(userId: string, id: string): Promise<CanvasDesignResponse> {
    const original = await this.prisma.canvasDesign.findFirst({
      where: { id, userId, isTemplate: false },
      select: { name: true, format: true, document: true },
    });
    if (!original) throw notFound();
    const name = `${COPY_PREFIX}${original.name}`.slice(0, CANVAS_DESIGN_NAME_MAX_LENGTH);
    return this.prisma.$transaction(async (tx) => {
      await this.planAccess.assertCanCreateCanvasDesign(userId, tx);
      await this.uploads.assertOwnedUploadIds(userId, collectUploadIds(original.document), tx);
      return tx.canvasDesign.create({
        data: {
          userId,
          name,
          format: original.format,
          document: original.document as Prisma.InputJsonValue,
        },
        select: DESIGN_SELECT,
      });
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    // As exportações caem com a arte, na mesma transação, e os PNG prontos são apagados do armazenamento depois
    // (BR-CANV-013). Arte que não é do usuário não apaga nada: a transação inteira volta e vira 404.
    const files = await this.prisma.$transaction(async (tx) => {
      const keys = await this.exports.deleteForDesign(tx, userId, id);
      const result = await tx.canvasDesign.deleteMany({ where: { id, userId, isTemplate: false } });
      if (result.count === 0) throw notFound();
      return keys;
    });
    await this.exports.deleteFiles(files);
  }

  /** Valida o documento e devolve o que se grava: o resultado do parse (não o corpo cru) e o format dele. */
  private async parse(raw: unknown) {
    const parsed = await parseCanvasDocument(raw);
    return {
      format: parsed.format,
      document: instanceToPlain(parsed) as Prisma.InputJsonObject,
    };
  }
}

function notFound(): NotFoundException {
  return new NotFoundException(CANVAS_DESIGN_NOT_FOUND_MESSAGE);
}
