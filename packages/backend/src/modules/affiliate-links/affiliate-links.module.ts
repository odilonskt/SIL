import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { RedisModule } from '../shared/redis/redis.module';
import { AffiliateLinksController } from './affiliate-links.controller';
import { AffiliateLinksService } from './affiliate-links.service';
import { PublicAffiliateLinksController } from './public-affiliate-links.controller';
import { RedirectController } from './redirect.controller';

@Module({
  imports: [PrismaModule, ApiKeysModule, MarketplaceModule, PlanAccessModule, RedisModule],
  controllers: [AffiliateLinksController, RedirectController, PublicAffiliateLinksController],
  providers: [AffiliateLinksService],
  exports: [AffiliateLinksService],
})
export class AffiliateLinksModule {}
