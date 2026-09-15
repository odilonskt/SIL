import { Injectable, NotImplementedException } from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import { MarketplaceProvider } from './interfaces/marketplace-provider.interface';
import { AmazonProvider } from './providers/amazon.provider';
import { EbayProvider } from './providers/ebay.provider';
import { EtsyProvider } from './providers/etsy.provider';
import { MercadoLivreProvider } from './providers/mercado-livre.provider';

@Injectable()
export class MarketplaceProviderRegistry {
  constructor(
    private readonly mercadoLivre: MercadoLivreProvider,
    private readonly amazon: AmazonProvider,
    private readonly ebay: EbayProvider,
    private readonly etsy: EtsyProvider,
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
      default:
        // Os demais marketplaces do enum ainda não têm integração oficial
        // implementada — não inventamos um adapter nem recorremos a
        // scraping como substituto.
        throw new NotImplementedException(
          `Integração com ${marketplace} ainda não está disponível`,
        );
    }
  }
}
