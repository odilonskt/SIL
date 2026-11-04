import { createHash } from 'crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MarketplaceProviderRegistry } from '../marketplace/marketplace-provider.registry';
import { MarketplaceTagsService } from '../marketplace/marketplace-tags.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisService } from '../shared/redis/redis.service';
import { CreateAffiliateLinkDto } from './dto/create-affiliate-link.dto';

const LINK_SELECT = {
  id: true,
  marketplace: true,
  input: true,
  generatedUrl: true,
  productId: true,
  createdAt: true,
} as const;

const CLICK_DEDUPE_SECONDS = 10 * 60;

@Injectable()
export class AffiliateLinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly providerRegistry: MarketplaceProviderRegistry,
    private readonly configService: ConfigService,
    private readonly planAccess: PlanAccessService,
    private readonly marketplaceTags: MarketplaceTagsService,
    private readonly redis: RedisService,
  ) {}

  // couponId é parâmetro INTERNO (CouponsService.share); nunca vem do DTO HTTP.
  async create(userId: string, dto: CreateAffiliateLinkDto, couponId?: string) {
    await this.planAccess.assertCanGenerateAffiliateLink(userId);

    const affiliateTag = await this.marketplaceTags.getDecryptedTag(userId, dto.marketplace);

    if (!affiliateTag) {
      throw new BadRequestException(
        `Configure seu ID de afiliado para ${dto.marketplace} antes de gerar links (PUT /marketplace-tags)`,
      );
    }

    const provider = this.providerRegistry.resolve(dto.marketplace);
    const { generatedUrl } = await provider.generateAffiliateLink({
      productUrl: dto.productUrl,
      affiliateTag,
    });

    const affiliateLink = await this.prisma.affiliateLink.create({
      data: {
        userId,
        marketplace: dto.marketplace,
        input: dto.productUrl,
        generatedUrl,
        productId: dto.productId,
        couponId,
      },
      select: LINK_SELECT,
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'AFFILIATE_LINK_GENERATED',
        entity: 'AffiliateLink',
        entityId: affiliateLink.id,
        userId,
      },
    });

    return this.withShortUrl(affiliateLink);
  }

  async findAll(userId: string) {
    const links = await this.prisma.affiliateLink.findMany({
      where: { userId },
      select: LINK_SELECT,
      orderBy: { createdAt: 'desc' },
    });

    return links.map((link) => this.withShortUrl(link));
  }

  // Rastreia o clique antes de mandar o visitante pro marketplace — sem
  // isso, "cliques"/CTR na analytics seria um número inventado. Verifica
  // se link existe (sem ownership: qualquer um pode rastrear clicks em
  // qualquer link, porque isso é um redirect público acessível por URL).
  async registerClickAndGetTarget(id: string, ip?: string, userAgent?: string): Promise<string> {
    const link = await this.prisma.affiliateLink.findUnique({
      where: { id },
      select: { generatedUrl: true },
    });

    if (!link) {
      throw new NotFoundException('Link não encontrado');
    }

    // Sem IP não há chave de dedupe confiável (um hash fixo colapsaria todos): grava normalmente.
    const firstClick = ip
      ? await this.redis.claimOnce(
          `dedupe:affiliate-click:${id}:${createHash('sha256').update(ip).digest('hex')}`,
          CLICK_DEDUPE_SECONDS,
        )
      : true;
    if (firstClick) {
      await this.prisma.affiliateLinkClick.create({
        data: { affiliateLinkId: id, ip, userAgent },
      });
    }

    return link.generatedUrl;
  }

  shortUrlFor(affiliateLinkId: string): string {
    const baseUrl = this.configService.get<string>('API_BASE_URL') || 'http://localhost:3001';
    return `${baseUrl}/api/v1/r/${affiliateLinkId}`;
  }

  private withShortUrl<T extends { id: string }>(link: T): T & { shortUrl: string } {
    return { ...link, shortUrl: this.shortUrlFor(link.id) };
  }
}
