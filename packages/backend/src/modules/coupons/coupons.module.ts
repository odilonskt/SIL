import { Module } from '@nestjs/common';
import { AffiliateLinksModule } from '../affiliate-links/affiliate-links.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { AdminCouponsController, CouponsController } from './coupons.controller';
import { CouponsService } from './coupons.service';

@Module({
  imports: [PrismaModule, MarketplaceModule, AffiliateLinksModule],
  controllers: [AdminCouponsController, CouponsController],
  providers: [CouponsService],
})
export class CouponsModule {}
