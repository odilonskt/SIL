import { Injectable } from '@nestjs/common';
import { MarketplaceProviderRegistry } from '../../marketplace/marketplace-provider.registry';
import { MarketplaceTagsService } from '../../marketplace/marketplace-tags.service';
import { PriceHistoryService } from '../../marketplace/price-history.service';
import { FactsLookup, OfferFactsGateway, ShortLinkResolver } from '../domain/monitor.ports';
import { isShortLinkHost } from '../domain/short-links';

/**
 * Dados do produto SÓ pela API oficial do provider da loja (`validateProductUrl`). Não baixa a página da loja, então
 * não há CAPTCHA para contornar. Loja reconhecida mas sem consulta oficial (Amazon sem credencial, lojas Awin) vira
 * `PRODUCT_UNAVAILABLE`: o produto é descartado, nunca raspado.
 */
@Injectable()
export class ProviderOfferFactsGateway extends OfferFactsGateway {
  constructor(
    private readonly registry: MarketplaceProviderRegistry,
    private readonly shortLinks: ShortLinkResolver,
    private readonly tags: MarketplaceTagsService,
    private readonly priceHistory: PriceHistoryService,
  ) {
    super();
  }

  async lookup(raw: string, userId: string): Promise<FactsLookup> {
    let url = parse(raw);
    if (url === null) {
      return { ok: false, reason: 'INVALID_URL' };
    }
    let marketplace = this.registry.detect(url);
    if (marketplace === null && isShortLinkHost(url.hostname)) {
      const resolved = parse((await this.shortLinks.resolve(url.toString())) ?? '');
      if (resolved !== null) {
        url = resolved;
        marketplace = this.registry.detect(url);
      }
    }
    if (marketplace === null) {
      return { ok: false, reason: 'UNSUPPORTED_STORE' };
    }
    try {
      const credential = await this.tags.getDecryptedTag(userId, marketplace);
      const data = await this.registry
        .resolve(marketplace)
        .validateProductUrl(url.toString(), credential ?? undefined);
      const verified = await this.priceHistory.verify(marketplace, data);
      return {
        ok: true,
        productUrl: url.toString(),
        facts: {
          marketplace,
          title: data.title,
          price: data.price,
          originalPrice: data.originalPrice,
          verifiedOriginalPrice: verified.originalPrice,
          currency: data.currency,
          imageUrl: data.imageUrl,
        },
      };
    } catch {
      return { ok: false, reason: 'PRODUCT_UNAVAILABLE' };
    }
  }
}

function parse(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}
