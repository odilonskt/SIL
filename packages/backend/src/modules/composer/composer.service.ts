import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Marketplace, SocialPlatform } from '../../../generated/prisma/client';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { getChannelCharLimit } from '../content/channel-char-limits';
import { ChannelSignatureService } from '../content/channel-signature.service';
import { ContentTemplatesService } from '../content/content-templates.service';
import { renderTemplate } from '../content/utils/render-template';
import { buildTemplateFacts } from '../content/utils/template-facts';
import { ProductData } from '../marketplace/interfaces/marketplace-provider.interface';
import { MarketplaceProviderRegistry } from '../marketplace/marketplace-provider.registry';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ComposeSalesPostDto } from './dto/compose-sales-post.dto';

const URL_NOT_SUPPORTED =
  'Não reconhecemos essa loja pela URL. Use o endereço da página do produto em uma loja suportada (https).';

export interface ComposePreview {
  connectionId: string;
  platform: SocialPlatform;
  label: string;
  text: string;
  charCount: number;
  warnings: string[];
}

interface Target {
  id: string;
  platform: SocialPlatform;
  label: string;
}

/**
 * Compose rápido em modo rascunho (#207): da URL ao anúncio pronto, SEM publicar. Detecta a loja pelo host,
 * lê preço/imagem só do provider oficial, gera (ou reaproveita) o link de afiliado do próprio usuário,
 * monta o texto a partir do template e cria um SalesPost DRAFT com os destinos. Publicar e agendar é #208.
 */
@Injectable()
export class ComposerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
    private readonly registry: MarketplaceProviderRegistry,
    private readonly affiliateLinks: AffiliateLinksService,
    private readonly templates: ContentTemplatesService,
    private readonly signatures: ChannelSignatureService,
  ) {}

  async compose(userId: string, dto: ComposeSalesPostDto) {
    await this.planAccess.assertUserActive(userId);

    // Tudo que é barato e do próprio usuário vem ANTES de qualquer chamada externa ou escrita.
    const url = this.parseHttpsUrl(dto.productUrl);
    const marketplace = this.registry.detect(url);
    if (!marketplace) {
      throw new BadRequestException(URL_NOT_SUPPORTED);
    }
    const targets = await this.resolveTargets(userId, dto);
    const template = await this.templates.getOwnedForUse(userId, dto.templateId);

    // Cada compose lê a API oficial com as credenciais da plataforma: o teto de links do plano limita isso
    // (mesmo reaproveitando um link existente), no mesmo espírito do #79.
    await this.planAccess.assertCanGenerateAffiliateLink(userId);

    const provider = this.registry.resolve(marketplace);
    const product = await provider.validateProductUrl(url.toString());

    const link = await this.getOrCreateAffiliateLink(userId, marketplace, url.toString());

    const singleTarget = targets.length === 1 ? targets[0] : undefined;
    const singleTargetId = singleTarget ? randomUUID() : undefined;
    // Atribuição por canal (?t=) só cabe quando há um único destino: a mensagem do SalesPost é uma só.
    const trackedLink = this.affiliateLinks.shortUrlFor(link.id, singleTargetId);

    const facts = this.productFacts(product);
    const baseText = renderTemplate(
      template.body,
      buildTemplateFacts(facts.product, { link: trackedLink, marketplace }),
    );

    const imageUrl = this.safeImageUrl(product.imageUrl);
    const salesPost = await this.prisma.salesPost.create({
      data: {
        userId,
        affiliateLinkId: link.id,
        message: baseText,
        imageUrl,
        status: 'DRAFT',
        targets: {
          create: targets.map((target) => ({
            ...(target === singleTarget && singleTargetId ? { id: singleTargetId } : {}),
            connectionId: target.id,
            status: 'DRAFT' as const,
          })),
        },
      },
      select: { id: true, status: true, message: true, imageUrl: true },
    });

    const previews = await Promise.all(
      targets.map((target) => this.previewFor(userId, target, baseText)),
    );

    return {
      salesPost,
      affiliateLink: { id: link.id, marketplace, shortUrl: trackedLink },
      product: {
        title: product.title,
        price: facts.product.price,
        originalPrice: facts.product.originalPrice,
        imageUrl,
        source: 'official-api' as const,
      },
      warnings: facts.warnings,
      previews,
    };
  }

  /** Só https, sem credenciais embutidas na URL; a loja é conferida depois pelo host exato do provider. */
  private parseHttpsUrl(raw: string): URL {
    let url: URL;
    try {
      url = new URL(raw.trim());
    } catch {
      throw new BadRequestException('URL do produto inválida');
    }
    if (url.protocol !== 'https:') {
      throw new BadRequestException('Use uma URL https:// do produto');
    }
    if (url.username || url.password) {
      throw new BadRequestException('A URL do produto não pode conter usuário ou senha');
    }
    return url;
  }

  /** Destino: exatamente um entre lista e conexões; tudo do próprio usuário e ativo, ausência = 404. */
  private async resolveTargets(userId: string, dto: ComposeSalesPostDto): Promise<Target[]> {
    const hasList = dto.channelListId !== undefined;
    const hasTargets = dto.targetIds !== undefined;
    if (hasList === hasTargets) {
      throw new BadRequestException('Informe exatamente um entre channelListId e targetIds');
    }

    if (dto.channelListId) {
      const list = await this.prisma.channelList.findFirst({
        where: { id: dto.channelListId, userId },
        select: { items: { select: { socialConnectionId: true } } },
      });
      if (!list) {
        throw new NotFoundException('Lista não encontrada');
      }
      const ids = list.items.map((item) => item.socialConnectionId);
      const connections = await this.findActiveConnections(userId, ids);
      if (connections.length === 0) {
        throw new BadRequestException('A lista não tem nenhum canal ativo');
      }
      return connections;
    }

    const ids = [...new Set(dto.targetIds)];
    const connections = await this.findActiveConnections(userId, ids);
    if (connections.length !== ids.length) {
      // Inexistente, de outro usuário ou inativa: a mesma resposta, sem revelar qual.
      throw new NotFoundException('Uma ou mais conexões selecionadas não foram encontradas');
    }
    return connections;
  }

  private async findActiveConnections(userId: string, ids: string[]): Promise<Target[]> {
    const rows = await this.prisma.socialConnection.findMany({
      where: { id: { in: ids }, userId, isActive: true },
      select: { id: true, platform: true, label: true },
    });
    return rows;
  }

  private async getOrCreateAffiliateLink(userId: string, marketplace: Marketplace, url: string) {
    const existing = await this.prisma.affiliateLink.findFirst({
      where: { userId, marketplace, input: url },
      select: { id: true },
    });
    if (existing) {
      return existing;
    }
    return this.affiliateLinks.create(userId, { marketplace, productUrl: url });
  }

  /**
   * Preço e preço original só quando o provider informa em BRL (o texto formata em reais): sem preço
   * oficial, ou em outra moeda, o anúncio sai sem preço. Nunca há desconto calculado.
   */
  private productFacts(product: ProductData) {
    const warnings: string[] = [];
    const inBrl = product.currency === 'BRL';
    if (product.price !== undefined && !inBrl) {
      warnings.push('O preço oficial não está em reais, então o anúncio sai sem preço.');
    }
    return {
      warnings,
      product: {
        name: product.title,
        description: product.description ?? '',
        price: inBrl && product.price !== undefined ? product.price : null,
        originalPrice: inBrl && product.originalPrice !== undefined ? product.originalPrice : null,
      },
    };
  }

  private safeImageUrl(imageUrl: string | undefined): string | undefined {
    if (!imageUrl) {
      return undefined;
    }
    try {
      return new URL(imageUrl).protocol === 'https:' ? imageUrl : undefined;
    } catch {
      return undefined;
    }
  }

  private async previewFor(
    userId: string,
    target: Target,
    baseText: string,
  ): Promise<ComposePreview> {
    const signature = await this.signatures.resolveForTarget(userId, {
      connectionId: target.id,
      platform: target.platform,
    });
    const text = signature ? `${baseText}\n\n${signature}` : baseText;
    const limit = getChannelCharLimit(target.platform);
    const warnings =
      text.length > limit
        ? [
            `Texto com ${text.length} caracteres excede o limite de ${limit} do canal ${target.platform}`,
          ]
        : [];
    return {
      connectionId: target.id,
      platform: target.platform,
      label: target.label,
      text,
      charCount: text.length,
      warnings,
    };
  }
}
