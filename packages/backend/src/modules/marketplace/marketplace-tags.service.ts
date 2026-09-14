import { Injectable } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { SetMarketplaceTagDto } from './dto/set-marketplace-tag.dto';

@Injectable()
export class MarketplaceTagsService {
  constructor(private readonly prisma: PrismaService) {}

  upsert(userId: string, dto: SetMarketplaceTagDto) {
    return this.prisma.marketplaceTag.upsert({
      where: {
        userId_marketplace: { userId, marketplace: dto.marketplace },
      },
      update: { affiliateTag: dto.affiliateTag },
      create: {
        userId,
        marketplace: dto.marketplace,
        affiliateTag: dto.affiliateTag,
      },
      select: { id: true, marketplace: true, affiliateTag: true, updatedAt: true },
    });
  }

  findAll(userId: string) {
    return this.prisma.marketplaceTag.findMany({
      where: { userId },
      select: { id: true, marketplace: true, affiliateTag: true, updatedAt: true },
    });
  }
}
