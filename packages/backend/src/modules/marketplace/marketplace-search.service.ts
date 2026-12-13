import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import {
  DiscoveredOffer,
  isOfferSearchProvider,
} from './interfaces/marketplace-provider.interface';
import { MarketplaceProviderRegistry } from './marketplace-provider.registry';
import { MarketplaceTagsService } from './marketplace-tags.service';

/** Teto fixo de itens por busca (BR-CHAT-014): 5 a 8; usamos o máximo. */
export const MARKETPLACE_SEARCH_MAX_ITEMS = 8;
const DEFAULT_SEARCH_MARKETPLACE: Marketplace = 'SHOPEE';

export type MarketplaceSearchResult =
  | { status: 'ok'; marketplace: Marketplace; offers: DiscoveredOffer[]; checkedAt: Date }
  | { status: 'unsupported'; supportedMarketplaces: Marketplace[] }
  | { status: 'no_credential'; marketplace: Marketplace }
  | { status: 'rate_limited'; marketplace: Marketplace }
  | { status: 'provider_error'; marketplace: Marketplace };

/** Busca de produtos pelo conector oficial, com a credencial do usuário da sessão. Nunca grava `Product`. */
@Injectable()
export class MarketplaceSearchService {
  private readonly logger = new Logger(MarketplaceSearchService.name);

  constructor(
    private readonly registry: MarketplaceProviderRegistry,
    private readonly tags: MarketplaceTagsService,
  ) {}

  async search(
    userId: string,
    query: string,
    marketplace: Marketplace = DEFAULT_SEARCH_MARKETPLACE,
  ): Promise<MarketplaceSearchResult> {
    const supportedMarketplaces = this.registry.searchableMarketplaces();
    if (!supportedMarketplaces.includes(marketplace)) {
      return { status: 'unsupported', supportedMarketplaces };
    }
    const provider = this.registry.resolve(marketplace);
    if (!isOfferSearchProvider(provider)) {
      return { status: 'unsupported', supportedMarketplaces };
    }

    const credential = await this.tags.getDecryptedTag(userId, marketplace);
    if (!credential) return { status: 'no_credential', marketplace };

    try {
      const page = await provider.searchOffers(
        { keyword: query, page: 1, limit: MARKETPLACE_SEARCH_MAX_ITEMS },
        credential,
      );
      return {
        status: 'ok',
        marketplace,
        offers: page.offers.slice(0, MARKETPLACE_SEARCH_MAX_ITEMS),
        checkedAt: new Date(),
      };
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === HttpStatus.TOO_MANY_REQUESTS) {
        return { status: 'rate_limited', marketplace };
      }
      // Só o nome do erro: a mensagem pode carregar corpo da resposta do provider.
      this.logger.warn(
        `Busca em ${marketplace} falhou: ${error instanceof Error ? error.name : 'erro desconhecido'}`,
      );
      return { status: 'provider_error', marketplace };
    }
  }
}
