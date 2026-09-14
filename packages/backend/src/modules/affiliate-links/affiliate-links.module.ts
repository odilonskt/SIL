import { Module } from '@nestjs/common';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { AffiliateLinksController } from './affiliate-links.controller';
import { AffiliateLinksService } from './affiliate-links.service';

@Module({
  imports: [PrismaModule, MarketplaceModule],
  controllers: [AffiliateLinksController],
  providers: [AffiliateLinksService],
})
export class AffiliateLinksModule {}
