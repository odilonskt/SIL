import { Injectable, NotFoundException } from '@nestjs/common';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { SocialPlatform } from '../../../generated/prisma/client';
import { PrismaService } from '../shared/prisma/prisma.service';
import { getChannelCharLimit } from './channel-char-limits';
import { ChannelSignatureService } from './channel-signature.service';
import { ContentTemplatesService } from './content-templates.service';
import { PreviewContentTemplateDto } from './dto/preview-content-template.dto';
import { renderTemplate } from './utils/render-template';
import { buildTemplateFacts, CouponFactsInput } from './utils/template-facts';

export interface PreviewResult {
  text: string;
  charCount: number;
  warnings: string[];
}

// Produto fixo pra prévia sem productId/affiliateLinkId (nunca inventa
// preço/desconto real de um produto de verdade — isso viria do servidor,
// nunca do cliente).
const SAMPLE_PRODUCT = {
  name: 'Produto de exemplo',
  description: 'Descrição de exemplo',
  price: 99.9,
  originalPrice: 149.9,
};
const SAMPLE_LINK = 'https://exemplo.com/produto-de-exemplo';
const SAMPLE_MARKETPLACE = 'AMAZON';

export interface ResolvedFacts {
  product: {
    name: string;
    description: string;
    price: number | null;
    originalPrice: number | null;
  };
  coupon: CouponFactsInput | null;
  link: string;
  marketplace: string;
}

/**
 * Orquestra a prévia: carrega template/produto/assinatura já escopados por
 * dono, renderiza e calcula avisos — nunca trunca. Responsabilidade
 * separada de ContentTemplatesService (CRUD) e de ChannelSignatureService
 * (CRUD + resolução), só compõe as duas (SRP).
 */
@Injectable()
export class ContentPreviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly templates: ContentTemplatesService,
    private readonly signatures: ChannelSignatureService,
    private readonly affiliateLinks: AffiliateLinksService,
  ) {}

  async preview(userId: string, dto: PreviewContentTemplateDto): Promise<PreviewResult> {
    // Lança 404 (template de outro usuário) ou 400 (sem {link}) antes de
    // qualquer outro trabalho.
    const template = await this.templates.getOwnedForUse(userId, dto.templateId);

    const platform = await this.resolvePlatform(userId, dto);
    const facts = await this.resolveFacts(userId, dto.affiliateLinkId);
    const signatureBody = await this.signatures.resolveForTarget(userId, {
      connectionId: dto.connectionId,
      platform,
    });

    let text = renderTemplate(
      template.body,
      buildTemplateFacts(facts.product, {
        link: facts.link,
        marketplace: facts.marketplace,
        coupon: facts.coupon,
      }),
    );
    if (signatureBody) {
      text = `${text}\n\n${signatureBody}`;
    }

    const warnings: string[] = [];
    const limit = getChannelCharLimit(platform);
    if (text.length > limit) {
      warnings.push(
        `Texto com ${text.length} caracteres excede o limite de ${limit} do canal ${platform}`,
      );
    }

    return { text, charCount: text.length, warnings };
  }

  // Público: a montagem automática (DeterministicCopyService) reaproveita a mesma resolução, já escopada por dono.
  async resolvePlatform(
    userId: string,
    dto: Pick<PreviewContentTemplateDto, 'connectionId' | 'platform'>,
  ): Promise<SocialPlatform> {
    if (dto.connectionId) {
      const connection = await this.prisma.socialConnection.findFirst({
        where: { id: dto.connectionId, userId },
        select: { platform: true },
      });
      if (!connection) {
        throw new NotFoundException('Conexão não encontrada');
      }
      return connection.platform;
    }

    // DTO garante (via ExactlyOnePreviewChannel) que platform está presente
    // quando connectionId não está.
    return dto.platform as SocialPlatform;
  }

  async resolveFacts(userId: string, affiliateLinkId?: string): Promise<ResolvedFacts> {
    if (!affiliateLinkId) {
      return {
        product: SAMPLE_PRODUCT,
        coupon: null,
        link: SAMPLE_LINK,
        marketplace: SAMPLE_MARKETPLACE,
      };
    }

    const affiliateLink = await this.prisma.affiliateLink.findFirst({
      where: { id: affiliateLinkId, userId },
      include: { product: true, coupon: true },
    });
    if (!affiliateLink || !affiliateLink.product) {
      throw new NotFoundException('Link de afiliado não encontrado');
    }

    const now = new Date();
    const coupon = affiliateLink.coupon;
    const validCoupon =
      coupon && coupon.status === 'ACTIVE' && coupon.startsAt <= now && coupon.expiresAt > now
        ? coupon
        : null;

    return {
      product: {
        name: affiliateLink.product.name,
        description: affiliateLink.product.description,
        price: affiliateLink.product.price,
        originalPrice: affiliateLink.product.originalPrice,
      },
      coupon: validCoupon
        ? {
            code: validCoupon.code,
            kind: validCoupon.kind,
            value: validCoupon.value,
            expiresAt: validCoupon.expiresAt,
          }
        : null,
      link: this.affiliateLinks.shortUrlFor(affiliateLink.id),
      marketplace: affiliateLink.marketplace,
    };
  }
}
