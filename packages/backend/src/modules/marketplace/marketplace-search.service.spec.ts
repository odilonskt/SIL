import { HttpException, HttpStatus } from '@nestjs/common';
import {
  DiscoveredOffer,
  isOfferSearchProvider,
} from './interfaces/marketplace-provider.interface';
import { MarketplaceProviderRegistry } from './marketplace-provider.registry';
import {
  MARKETPLACE_SEARCH_MAX_ITEMS,
  MarketplaceSearchService,
} from './marketplace-search.service';
import { MarketplaceTagsService } from './marketplace-tags.service';

const offer = (i: number): DiscoveredOffer => ({
  externalId: `id${i}`,
  title: `Fone ${i}`,
  price: 10 + i,
  offerLink: 'https://s.shopee.com.br/x',
  priceCheckedAt: new Date(),
});

describe('MarketplaceSearchService', () => {
  const searchOffers = jest.fn();
  const getDecryptedTag = jest.fn();
  const registry = {
    searchableMarketplaces: jest.fn(() => ['SHOPEE']),
    resolve: jest.fn(() => ({ searchOffers })),
  };
  const service = new MarketplaceSearchService(
    registry as unknown as MarketplaceProviderRegistry,
    { getDecryptedTag } as unknown as MarketplaceTagsService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    getDecryptedTag.mockImplementation((userId: string) => Promise.resolve(`cred-${userId}`));
    searchOffers.mockResolvedValue({
      offers: Array.from({ length: 12 }, (_, i) => offer(i)),
      page: 1,
      hasNextPage: true,
    });
  });

  it('aplica o teto de itens e pede a página 1', async () => {
    const r = await service.search('A', 'fone');
    expect(r.status === 'ok' && r.offers).toHaveLength(MARKETPLACE_SEARCH_MAX_ITEMS);
    expect(searchOffers).toHaveBeenCalledWith(
      expect.objectContaining({ keyword: 'fone', page: 1 }),
      'cred-A',
    );
  });

  it('marketplace sem busca: unsupported sem chamada externa nem credencial', async () => {
    const r = await service.search('A', 'fone', 'MERCADO_LIVRE' as never);
    expect(r).toEqual({ status: 'unsupported', supportedMarketplaces: ['SHOPEE'] });
    expect(searchOffers).not.toHaveBeenCalled();
    expect(getDecryptedTag).not.toHaveBeenCalled();
  });

  it('sem credencial: não chama o provider', async () => {
    getDecryptedTag.mockResolvedValue(null);
    expect((await service.search('A', 'fone')).status).toBe('no_credential');
    expect(searchOffers).not.toHaveBeenCalled();
  });

  it('429 vira rate_limited', async () => {
    searchOffers.mockRejectedValue(new HttpException('corpo cru', HttpStatus.TOO_MANY_REQUESTS));
    expect((await service.search('A', 'fone')).status).toBe('rate_limited');
  });

  it('erro do provider vira provider_error sem vazar a mensagem', async () => {
    searchOffers.mockRejectedValue(new Error('segredo cred-A stack'));
    const r = await service.search('A', 'fone');
    expect(r).toEqual({ status: 'provider_error', marketplace: 'SHOPEE' });
  });

  it('usa só o userId da sessão e B nunca recebe a credencial de A', async () => {
    await service.search('A', 'fone');
    await service.search('B', 'fone');
    expect(getDecryptedTag.mock.calls).toEqual([
      ['A', 'SHOPEE'],
      ['B', 'SHOPEE'],
    ]);
    expect(searchOffers.mock.calls[1][1]).toBe('cred-B');
    expect(JSON.stringify(await service.search('B', 'fone'))).not.toContain('cred-');
  });

  it('isOfferSearchProvider', () => {
    expect(isOfferSearchProvider({ searchOffers })).toBe(true);
    expect(isOfferSearchProvider({})).toBe(false);
    expect(isOfferSearchProvider(null)).toBe(false);
  });
});
