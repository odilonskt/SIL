import { Module } from '@nestjs/common';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { MarketplacePreviewController } from './marketplace-preview.controller';
import { MarketplaceTagsController } from './marketplace-tags.controller';
import { MarketplaceTagsService } from './marketplace-tags.service';
import { MarketplaceProviderRegistry } from './marketplace-provider.registry';
import { AliExpressProvider } from './providers/aliexpress.provider';
import { AmazonProvider } from './providers/amazon.provider';
import { EbayProvider } from './providers/ebay.provider';
import { EtsyProvider } from './providers/etsy.provider';
import { JdUnionProvider } from './providers/jd-union.provider';
import { MercadoLivreProvider } from './providers/mercado-livre.provider';
import { RakutenProvider } from './providers/rakuten.provider';
import { ShopeeProvider } from './providers/shopee.provider';

@Module({
  imports: [PrismaModule],
  controllers: [MarketplaceTagsController, MarketplacePreviewController],
  providers: [
    MarketplaceTagsService,
    MarketplaceProviderRegistry,
    MercadoLivreProvider,
    AmazonProvider,
    EbayProvider,
    EtsyProvider,
    AliExpressProvider,
    ShopeeProvider,
    JdUnionProvider,
    RakutenProvider,
  ],
  exports: [MarketplaceProviderRegistry],
})
export class MarketplaceModule {}
