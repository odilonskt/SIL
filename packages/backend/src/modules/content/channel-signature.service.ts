import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { SocialPlatform } from '../../../generated/prisma/client';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { deleteOwned, updateOwned } from '../shared/prisma/owned-write';
import { PrismaService } from '../shared/prisma/prisma.service';
import {
  CreateChannelSignatureDto,
  UpdateChannelSignatureDto,
} from './dto/create-channel-signature.dto';
import { placeholdersUsedIn } from './utils/render-template';
import { MAX_LIST_ITEMS } from '../shared/pagination/max-list-items';

// ChannelSignature SHALL NOT conter {link} nem variáveis de preço (spec
// "Assinatura por canal") — ela nunca carrega o CTA/link de afiliado nem
// preço, só identidade/rodapé.
const FORBIDDEN_SIGNATURE_VARIABLES = ['link', 'preco', 'preco_original', 'desconto'];

const BRAND_NAME_MAX = 60;
const BRAND_LINK_MAX = 200;
const SIGNATURE_BODY_MAX = 300;
// Marcação de formatação dos canais (Markdown/HTML/WhatsApp): o usuário não injeta negrito, tag ou link embutido.
const FORMATTING_CHARS = /[*_~`<>[\]]/;
// Controle exceto \n (o rodapé pode ter mais de uma linha), mais os invisíveis que reordenam ou escondem o texto:
// C1, hífen suave, espaço de largura zero, marcas e sobreposições bidi, separadores de linha/parágrafo e BOM.
// ZWJ/ZWNJ (U+200C/D) ficam de fora de propósito: emojis compostos dependem deles.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS =
  /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u00AD\u200B\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/;

function assertText(label: string, value: string, max: number, singleLine: boolean): void {
  if (value.length > max) {
    throw new BadRequestException(`${label}: máximo de ${max} caracteres`);
  }
  if (CONTROL_CHARS.test(value) || (singleLine && value.includes('\n'))) {
    throw new BadRequestException(
      `${label} não pode conter quebra de linha ou caracteres de controle`,
    );
  }
  const bad = value.match(FORMATTING_CHARS);
  if (bad) {
    throw new BadRequestException(
      `${label} não pode conter o caractere "${bad[0]}" (formatação do canal)`,
    );
  }
}

function assertBrandLink(link: string): void {
  let url: URL | null = null;
  try {
    url = new URL(link);
  } catch {
    url = null;
  }
  if (
    link.length > BRAND_LINK_MAX ||
    /\s/.test(link) ||
    CONTROL_CHARS.test(link) ||
    !url ||
    url.protocol !== 'https:'
  ) {
    throw new BadRequestException(
      `Link da marca inválido: só https é aceito, sem espaços, com até ${BRAND_LINK_MAX} caracteres`,
    );
  }
  if (url.username || url.password) {
    throw new BadRequestException('Link da marca não pode conter usuário ou senha');
  }
}

export interface SignatureFields {
  body: string;
  brandName?: string | null;
  brandLink?: string | null;
}

function assertNoForbiddenVariables(body: string): void {
  const forbidden = placeholdersUsedIn(body).filter((v) =>
    FORBIDDEN_SIGNATURE_VARIABLES.includes(v),
  );
  if (forbidden.length > 0) {
    throw new BadRequestException(
      `Assinatura não pode conter: ${forbidden.join(', ')} (link e preço são sempre do post, nunca da assinatura)`,
    );
  }
}

function assertBrand({ brandName, brandLink }: SignatureFields): void {
  if (brandName) assertText('Nome da marca', brandName, BRAND_NAME_MAX, true);
  if (brandLink) assertBrandLink(brandLink);
}

// Gravação: regras completas (variáveis proibidas, rodapé sem formatação, marca).
export function assertValidSignature(sig: SignatureFields): void {
  assertNoForbiddenVariables(sig.body);
  assertText('Rodapé', sig.body, SIGNATURE_BODY_MAX, false);
  assertBrand(sig);
}

// Envio (falha fechada): marca e variáveis proibidas são revalidadas. O texto do rodapé NÃO passa pelas regras novas de
// formatação: um rodapé antigo como "Siga @minha_loja" continua publicando; só a edição exige o formato novo.
function toBlock(sig: SignatureFields): string {
  assertNoForbiddenVariables(sig.body);
  assertBrand(sig);
  return [sig.brandName, sig.brandLink, sig.body].filter(Boolean).join('\n');
}

@Injectable()
export class ChannelSignatureService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
  ) {}

  async create(userId: string, dto: CreateChannelSignatureDto) {
    assertValidSignature(dto);

    if (dto.connectionId) {
      const connection = await this.prisma.socialConnection.findFirst({
        where: { id: dto.connectionId, userId },
        select: { id: true },
      });
      if (!connection) {
        throw new NotFoundException('Conexão não encontrada');
      }
    }

    await this.planAccess.assertCanCreateChannelSignature(userId);

    return this.prisma.channelSignature.create({
      data: {
        userId,
        body: dto.body,
        brandName: dto.brandName ?? null,
        brandLink: dto.brandLink ?? null,
        connectionId: dto.connectionId ?? null,
        platform: dto.platform ?? null,
      },
    });
  }

  findAll(userId: string) {
    return this.prisma.channelSignature.findMany({
      where: { userId },
      select: {
        id: true,
        connectionId: true,
        platform: true,
        body: true,
        brandName: true,
        brandLink: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: MAX_LIST_ITEMS,
    });
  }

  async update(userId: string, id: string, dto: UpdateChannelSignatureDto) {
    assertValidSignature(dto);

    await updateOwned(this.prisma.channelSignature, {
      id,
      userId,
      data: { body: dto.body, brandName: dto.brandName, brandLink: dto.brandLink },
      notFoundMessage: 'Assinatura não encontrada',
    });

    return this.prisma.channelSignature.findFirst({ where: { id, userId } });
  }

  async remove(userId: string, id: string) {
    await deleteOwned(this.prisma.channelSignature, {
      id,
      userId,
      notFoundMessage: 'Assinatura não encontrada',
    });

    return { message: 'Assinatura removida com sucesso' };
  }

  /**
   * Resolução "mais específico vence" (design.md D4): se existir assinatura
   * pra essa connectionId exata, usa ela; senão cai pra assinatura da
   * platform; senão, nenhuma (string vazia).
   */
  async resolveForTarget(
    userId: string,
    target: { connectionId?: string; platform?: SocialPlatform },
  ): Promise<string> {
    if (target.connectionId) {
      const byConnection = await this.prisma.channelSignature.findFirst({
        where: { userId, connectionId: target.connectionId },
        select: { body: true, brandName: true, brandLink: true },
      });
      if (byConnection) return toBlock(byConnection);
    }

    if (target.platform) {
      // A tela salva "WHATSAPP"; as conexões reais são WHATSAPP_ZAPI/WHATSAPP_ASSISTED: elas herdam essa assinatura.
      const platforms: SocialPlatform[] = [target.platform];
      if (target.platform.startsWith('WHATSAPP_')) platforms.push('WHATSAPP');
      for (const platform of platforms) {
        const byPlatform = await this.prisma.channelSignature.findFirst({
          where: { userId, platform },
          select: { body: true, brandName: true, brandLink: true },
        });
        if (byPlatform) return toBlock(byPlatform);
      }
    }

    return '';
  }
}
