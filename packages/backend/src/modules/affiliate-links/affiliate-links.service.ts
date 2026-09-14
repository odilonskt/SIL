import { BadRequestException, Injectable } from '@nestjs/common';
import { MarketplaceProviderRegistry } from '../marketplace/marketplace-provider.registry';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateAffiliateLinkDto } from './dto/create-affiliate-link.dto';

const LINK_SELECT = {
  id: true,
  marketplace: true,
  input: true,
  generatedUrl: true,
  productId: true,
  createdAt: true,
} as const;

@Injectable()
export class AffiliateLinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly providerRegistry: MarketplaceProviderRegistry,
  ) {}

  async create(userId: string, dto: CreateAffiliateLinkDto) {
    const tag = await this.prisma.marketplaceTag.findUnique({
      where: {
        userId_marketplace: { userId, marketplace: dto.marketplace },
      },
      select: { affiliateTag: true },
    });

    if (!tag) {
      throw new BadRequestException(
        `Configure seu ID de afiliado para ${dto.marketplace} antes de gerar links (PUT /marketplace-tags)`,
      );
    }

    const provider = this.providerRegistry.resolve(dto.marketplace);
    const { generatedUrl } = await provider.generateAffiliateLink({
      productUrl: dto.productUrl,
      affiliateTag: tag.affiliateTag,
    });

    const affiliateLink = await this.prisma.affiliateLink.create({
      data: {
        userId,
        marketplace: dto.marketplace,
        input: dto.productUrl,
        generatedUrl,
        productId: dto.productId,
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

    return affiliateLink;
  }

  findAll(userId: string) {
    return this.prisma.affiliateLink.findMany({
      where: { userId },
      select: LINK_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }
}
