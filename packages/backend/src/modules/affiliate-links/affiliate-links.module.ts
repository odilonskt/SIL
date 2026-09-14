import { Module } from '@nestjs/common';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { AffiliateLinksController } from './affiliate-links.controller';
import { AffiliateLinksService } from './affiliate-links.service';
import { RedirectController } from './redirect.controller';

@Module({
  imports: [PrismaModule, MarketplaceModule],
  controllers: [AffiliateLinksController, RedirectController],
  providers: [AffiliateLinksService],
  exports: [AffiliateLinksService],
})
export class AffiliateLinksModule {}
