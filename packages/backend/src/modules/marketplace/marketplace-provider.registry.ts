import { Injectable, NotImplementedException } from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import { MarketplaceProvider } from './interfaces/marketplace-provider.interface';
import { AliExpressProvider } from './providers/aliexpress.provider';
import { AmazonProvider } from './providers/amazon.provider';
import { EbayProvider } from './providers/ebay.provider';
import { EtsyProvider } from './providers/etsy.provider';
import { JdUnionProvider } from './providers/jd-union.provider';
import { MercadoLivreProvider } from './providers/mercado-livre.provider';
import { RakutenProvider } from './providers/rakuten.provider';
import { ShopeeProvider } from './providers/shopee.provider';

// MAGAZINE_LUIZA, AMERICANAS e CASAS_BAHIA não têm API de afiliados própria
// e pesquisável: os programas de afiliados deles rodam via redes terceiras
// (Awin/Lomadee/Rakuten/Afilio) sem endpoint público de geração de link ou
// consulta de produto por URL, ou (Magalu) só via um dashboard web próprio
// sem API documentada. TIKTOK_SHOP tem uma Affiliate API oficial, mas só
// cobre produtos já cadastrados no programa de afiliados por cada
// vendedor via OAuth de criador — um fluxo bem diferente do "cole a URL do
// produto" dos outros adapters, que precisa de uma decisão de produto
// própria antes de implementar. LAZADA também não tem uma API própria de
// geração de link de afiliado documentada publicamente — o programa de
// afiliados da Lazada roda através de redes terceiras (ex.: Involve Asia,
// Access Trade), sem endpoint first-party equivalente ao da AliExpress/
// Shopee/JD Union. Nenhum desses vira scraping como substituto — ficam
// honestamente não implementados.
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
      default:
        throw new NotImplementedException(
          `Integração com ${marketplace} ainda não está disponível`,
        );
    }
  }
}
