import { Module } from '@nestjs/common';
import { AffiliateLinksModule } from '../affiliate-links/affiliate-links.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { CryptoModule } from '../shared/crypto/crypto.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { CouponAggregatorService } from './coupon-aggregator.service';
import { AdminCouponsController, CouponsController } from './coupons.controller';
import { CouponsService } from './coupons.service';
import { AwinCouponAdapter } from './providers/awin-coupon.adapter';

@Module({
  imports: [PrismaModule, CryptoModule, MarketplaceModule, AffiliateLinksModule],
  controllers: [AdminCouponsController, CouponsController],
  providers: [CouponsService, CouponAggregatorService, AwinCouponAdapter],
  exports: [CouponAggregatorService],
})
export class CouponsModule {}
