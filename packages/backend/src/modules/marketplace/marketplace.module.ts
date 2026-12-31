import { Module } from '@nestjs/common';
import { CryptoModule } from '../shared/crypto/crypto.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { MarketplacePreviewController } from './marketplace-preview.controller';
import { MarketplacePreviewService } from './marketplace-preview.service';
import { MarketplaceSearchService } from './marketplace-search.service';
import { MarketplaceTagsController } from './marketplace-tags.controller';
import { MarketplaceTagsService } from './marketplace-tags.service';
import { PriceHistoryService } from './price-history.service';
import { ProductPageScannerService } from './product-page-scanner.service';
import { MarketplaceProviderRegistry } from './marketplace-provider.registry';
import { MARKETPLACE_PROVIDERS } from './marketplace-provider.tokens';
import { MarketplaceProvider } from './interfaces/marketplace-provider.interface';
import { AwinLinkBuilderService } from './awin/awin-link-builder.service';
import { AdidasProvider } from './providers/adidas.provider';
import { AliExpressProvider } from './providers/aliexpress.provider';
import { AmazonProvider } from './providers/amazon.provider';
import { AmericanasProvider } from './providers/americanas.provider';
import { AwinGenericProvider } from './providers/awin-generic.provider';
import { BookingComProvider } from './providers/booking-com.provider';
import { CasasBahiaProvider } from './providers/casas-bahia.provider';
import { CeaProvider } from './providers/cea.provider';
import { CentauroProvider } from './providers/centauro.provider';
import { DafitiProvider } from './providers/dafiti.provider';
import { DecathlonProvider } from './providers/decathlon.provider';
import { DouglasProvider } from './providers/douglas.provider';
import { DysonProvider } from './providers/dyson.provider';
import { EbayProvider } from './providers/ebay.provider';
import { EtsyProvider } from './providers/etsy.provider';
import { ExpediaProvider } from './providers/expedia.provider';
import { FastShopProvider } from './providers/fast-shop.provider';
import { HiltonProvider } from './providers/hilton.provider';
import { HpProvider } from './providers/hp.provider';
import { IkeaProvider } from './providers/ikea.provider';
import { JdUnionProvider } from './providers/jd-union.provider';
import { KabumProvider } from './providers/kabum.provider';
import { LeroyMerlinProvider } from './providers/leroy-merlin.provider';
import { LookfantasticProvider } from './providers/lookfantastic.provider';
import { MagazineLuizaProvider } from './providers/magazine-luiza.provider';
import { MercadoLivreProvider } from './providers/mercado-livre.provider';
import { NaturaProvider } from './providers/natura.provider';
import { NetshoesProvider } from './providers/netshoes.provider';
import { NikeProvider } from './providers/nike.provider';
import { NordvpnProvider } from './providers/nordvpn.provider';
import { RakutenProvider } from './providers/rakuten.provider';
import { RennerProvider } from './providers/renner.provider';
import { SamsungProvider } from './providers/samsung.provider';
import { SephoraProvider } from './providers/sephora.provider';
import { ShopeeProvider } from './providers/shopee.provider';
import { SkyProvider } from './providers/sky.provider';
import { TemuProvider } from './providers/temu.provider';
import { TokStokProvider } from './providers/tok-stok.provider';
import { TripComProvider } from './providers/trip-com.provider';
import { UnderArmourProvider } from './providers/under-armour.provider';
import { VodafoneProvider } from './providers/vodafone.provider';
import { WayfairProvider } from './providers/wayfair.provider';

// Único lugar que precisa ser editado ao adicionar um novo marketplace: o
// MarketplaceProviderRegistry resolve a partir deste array via o token
// MARKETPLACE_PROVIDERS, sem precisar de um parâmetro de constructor (ou um
// `case` no switch) novo por provider.
export const MARKETPLACE_PROVIDER_CLASSES = [
  MercadoLivreProvider,
  AmazonProvider,
  EbayProvider,
  EtsyProvider,
  AliExpressProvider,
  ShopeeProvider,
  JdUnionProvider,
  RakutenProvider,
  MagazineLuizaProvider,
  AmericanasProvider,
  CasasBahiaProvider,
  KabumProvider,
  NaturaProvider,
  NetshoesProvider,
  CentauroProvider,
  DecathlonProvider,
  DafitiProvider,
  RennerProvider,
  CeaProvider,
  FastShopProvider,
  TokStokProvider,
  LeroyMerlinProvider,
  IkeaProvider,
  AwinGenericProvider,
  NikeProvider,
  AdidasProvider,
  UnderArmourProvider,
  SamsungProvider,
  DysonProvider,
  ExpediaProvider,
  HiltonProvider,
  TripComProvider,
  SephoraProvider,
  LookfantasticProvider,
  DouglasProvider,
  VodafoneProvider,
  SkyProvider,
  WayfairProvider,
  NordvpnProvider,
  BookingComProvider,
  HpProvider,
  TemuProvider,
] as const;

@Module({
  imports: [PrismaModule, CryptoModule, PlanAccessModule],
  controllers: [MarketplaceTagsController, MarketplacePreviewController],
  providers: [
    MarketplaceTagsService,
    MarketplaceProviderRegistry,
    MarketplaceSearchService,
    MarketplacePreviewService,
    ProductPageScannerService,
    PriceHistoryService,
    AwinLinkBuilderService,
    ...MARKETPLACE_PROVIDER_CLASSES,
    {
      provide: MARKETPLACE_PROVIDERS,
      useFactory: (...providers: MarketplaceProvider[]): MarketplaceProvider[] => providers,
      inject: [...MARKETPLACE_PROVIDER_CLASSES],
    },
  ],
  exports: [
    MarketplaceProviderRegistry,
    MarketplaceTagsService,
    MarketplaceSearchService,
    AwinLinkBuilderService,
    PriceHistoryService,
  ],
})
export class MarketplaceModule {}
