import { Injectable, NotImplementedException } from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import { MarketplaceProvider } from './interfaces/marketplace-provider.interface';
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
import { TokStokProvider } from './providers/tok-stok.provider';
import { TripComProvider } from './providers/trip-com.provider';
import { UnderArmourProvider } from './providers/under-armour.provider';
import { VodafoneProvider } from './providers/vodafone.provider';
import { WayfairProvider } from './providers/wayfair.provider';

// TIKTOK_SHOP tem uma Affiliate API oficial, mas só cobre produtos já
// cadastrados no programa de afiliados por cada vendedor via OAuth de
// criador — um fluxo bem diferente do "cole a URL do produto" dos outros
// adapters, que precisa de uma decisão de produto própria antes de
// implementar. LAZADA não tem API própria de geração de link de afiliado
// documentada publicamente — o programa de afiliados da Lazada roda através
// de redes terceiras (ex.: Involve Asia, Access Trade), sem endpoint
// first-party equivalente ao da AliExpress/Shopee/JD Union. Nenhum desses
// vira scraping como substituto — fica honestamente não implementado.
//
// MAGAZINE_LUIZA, AMERICANAS, CASAS_BAHIA, KABUM, NATURA, NETSHOES,
// CENTAURO, DECATHLON, DAFITI, RENNER, CEA, FAST_SHOP, TOK_STOK,
// LEROY_MERLIN e IKEA não têm API própria de afiliados — mas todas rodam o
// programa 100% através da Awin (rede oficial e documentada, não scraping
// nem bypass), então geram link de verdade via AwinLinkBuilderService em
// vez de cair no NotImplementedException do default abaixo. AWIN_OUTRAS é o
// mesmo mecanismo, mas genérico: a Awin tem mais de 30 mil anunciantes no
// mundo, aprovados individualmente por conta de publisher — não dá (nem faz
// sentido) cadastrar um enum por loja, então esse caso aceita qualquer
// advertiserId que a conta Awin do próprio usuário já tenha aprovado.
//
// NIKE, ADIDAS, UNDER_ARMOUR, SAMSUNG, DYSON, EXPEDIA, HILTON, TRIP_COM,
// SEPHORA, LOOKFANTASTIC, DOUGLAS, VODAFONE, SKY, WAYFAIR, NORDVPN,
// BOOKING_COM e HP são marcas globais confirmadas (via merchant-profile
// público na própria Awin) que também rodam o programa de afiliados
// através dela — mesmo mecanismo, alcance internacional.
@Injectable()
export class MarketplaceProviderRegistry {
  constructor(
    private readonly mercadoLivre: MercadoLivreProvider,
    private readonly amazon: AmazonProvider,
    private readonly ebay: EbayProvider,
    private readonly etsy: EtsyProvider,
    private readonly aliexpress: AliExpressProvider,
    private readonly shopee: ShopeeProvider,
    private readonly jdUnion: JdUnionProvider,
    private readonly rakuten: RakutenProvider,
    private readonly magazineLuiza: MagazineLuizaProvider,
    private readonly americanas: AmericanasProvider,
    private readonly casasBahia: CasasBahiaProvider,
    private readonly kabum: KabumProvider,
    private readonly natura: NaturaProvider,
    private readonly netshoes: NetshoesProvider,
    private readonly centauro: CentauroProvider,
    private readonly decathlon: DecathlonProvider,
    private readonly dafiti: DafitiProvider,
    private readonly renner: RennerProvider,
    private readonly cea: CeaProvider,
    private readonly fastShop: FastShopProvider,
    private readonly tokStok: TokStokProvider,
    private readonly leroyMerlin: LeroyMerlinProvider,
    private readonly ikea: IkeaProvider,
    private readonly awinGeneric: AwinGenericProvider,
    private readonly nike: NikeProvider,
    private readonly adidas: AdidasProvider,
    private readonly underArmour: UnderArmourProvider,
    private readonly samsung: SamsungProvider,
    private readonly dyson: DysonProvider,
    private readonly expedia: ExpediaProvider,
    private readonly hilton: HiltonProvider,
    private readonly tripCom: TripComProvider,
    private readonly sephora: SephoraProvider,
    private readonly lookfantastic: LookfantasticProvider,
    private readonly douglas: DouglasProvider,
    private readonly vodafone: VodafoneProvider,
    private readonly sky: SkyProvider,
    private readonly wayfair: WayfairProvider,
    private readonly nordvpn: NordvpnProvider,
    private readonly bookingCom: BookingComProvider,
    private readonly hp: HpProvider,
  ) {}

  resolve(marketplace: Marketplace): MarketplaceProvider {
    switch (marketplace) {
      case 'MERCADO_LIVRE':
        return this.mercadoLivre;
      case 'AMAZON':
        return this.amazon;
      case 'EBAY':
        return this.ebay;
      case 'ETSY':
        return this.etsy;
      case 'ALIEXPRESS':
        return this.aliexpress;
      case 'SHOPEE':
        return this.shopee;
      case 'JD_COM':
        return this.jdUnion;
      case 'RAKUTEN':
        return this.rakuten;
      case 'MAGAZINE_LUIZA':
        return this.magazineLuiza;
      case 'AMERICANAS':
        return this.americanas;
      case 'CASAS_BAHIA':
        return this.casasBahia;
      case 'KABUM':
        return this.kabum;
      case 'NATURA':
        return this.natura;
      case 'NETSHOES':
        return this.netshoes;
      case 'CENTAURO':
        return this.centauro;
      case 'DECATHLON':
        return this.decathlon;
      case 'DAFITI':
        return this.dafiti;
      case 'RENNER':
        return this.renner;
      case 'CEA':
        return this.cea;
      case 'FAST_SHOP':
        return this.fastShop;
      case 'TOK_STOK':
        return this.tokStok;
      case 'LEROY_MERLIN':
        return this.leroyMerlin;
      case 'IKEA':
        return this.ikea;
      case 'AWIN_OUTRAS':
        return this.awinGeneric;
      case 'NIKE':
        return this.nike;
      case 'ADIDAS':
        return this.adidas;
      case 'UNDER_ARMOUR':
        return this.underArmour;
      case 'SAMSUNG':
        return this.samsung;
      case 'DYSON':
        return this.dyson;
      case 'EXPEDIA':
        return this.expedia;
      case 'HILTON':
        return this.hilton;
      case 'TRIP_COM':
        return this.tripCom;
      case 'SEPHORA':
        return this.sephora;
      case 'LOOKFANTASTIC':
        return this.lookfantastic;
      case 'DOUGLAS':
        return this.douglas;
      case 'VODAFONE':
        return this.vodafone;
      case 'SKY':
        return this.sky;
      case 'WAYFAIR':
        return this.wayfair;
      case 'NORDVPN':
        return this.nordvpn;
      case 'BOOKING_COM':
        return this.bookingCom;
      case 'HP':
        return this.hp;
      default:
        throw new NotImplementedException(
          `Integração com ${marketplace} ainda não está disponível`,
        );
    }
  }
}
