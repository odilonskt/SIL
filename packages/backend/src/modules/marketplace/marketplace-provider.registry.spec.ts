import { BadRequestException, NotImplementedException } from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import { MarketplaceProvider } from './interfaces/marketplace-provider.interface';
import { MarketplaceProviderRegistry } from './marketplace-provider.registry';
import { MARKETPLACE_PROVIDER_CLASSES } from './marketplace.module';
import { AmazonProvider } from './providers/amazon.provider';

/** Cria uma classe de provider fake distinta a cada chamada, com seu próprio `static marketplace`. */
function fakeProvider(marketplace?: Marketplace): MarketplaceProvider {
  class FakeProvider implements MarketplaceProvider {
    static readonly marketplace = marketplace as Marketplace;
    generateAffiliateLink() {
      return Promise.resolve({ generatedUrl: 'https://example.com' });
    }
    validateProductUrl() {
      return Promise.resolve({ title: 'fake' });
    }
  }
  return new FakeProvider();
}

describe('MarketplaceProviderRegistry', () => {
  it('resolve() encontra o provider certo pro marketplace certo', () => {
    const mercadoLivre = fakeProvider('MERCADO_LIVRE');
    const amazon = fakeProvider('AMAZON');
    const registry = new MarketplaceProviderRegistry([mercadoLivre, amazon]);
    registry.onModuleInit();

    expect(registry.resolve('MERCADO_LIVRE')).toBe(mercadoLivre);
    expect(registry.resolve('AMAZON')).toBe(amazon);
  });

  it('resolve() lança NotImplementedException pra um marketplace sem provider', () => {
    const registry = new MarketplaceProviderRegistry([fakeProvider('MERCADO_LIVRE')]);
    registry.onModuleInit();

    expect(() => registry.resolve('LAZADA')).toThrow(NotImplementedException);
  });

  it('onModuleInit() falha o boot se dois providers declararem o mesmo marketplace', () => {
    const registry = new MarketplaceProviderRegistry([
      fakeProvider('MERCADO_LIVRE'),
      fakeProvider('MERCADO_LIVRE'),
    ]);

    expect(() => registry.onModuleInit()).toThrow(/já está registrado/);
  });

  it('onModuleInit() falha o boot se um provider não declarar "static readonly marketplace"', () => {
    const registry = new MarketplaceProviderRegistry([fakeProvider(undefined)]);

    expect(() => registry.onModuleInit()).toThrow(/não declara/);
  });

  describe('marketplaceFor(): a loja do link manda', () => {
    const shopee = Object.assign(fakeProvider('SHOPEE'), {
      acceptsTargetUrl: (url: URL) => url.hostname.endsWith('shopee.com.br'),
    });
    const registry = new MarketplaceProviderRegistry([shopee, fakeProvider('MERCADO_LIVRE')]);
    registry.onModuleInit();

    it('URL da Shopee vence a loja escolhida errada', () => {
      expect(registry.marketplaceFor('https://shopee.com.br/produto-i.1.2', 'MERCADO_LIVRE')).toBe(
        'SHOPEE',
      );
    });

    it('URL reconhecida sem escolha do cliente: usa a loja da URL', () => {
      expect(registry.marketplaceFor('https://s.shopee.com.br/abc')).toBe('SHOPEE');
    });

    it('URL não reconhecida: vale a escolha do cliente; sem escolha, 400', () => {
      expect(registry.marketplaceFor('https://outra-loja.com/p/1', 'MERCADO_LIVRE')).toBe(
        'MERCADO_LIVRE',
      );
      expect(() => registry.marketplaceFor('https://outra-loja.com/p/1')).toThrow(
        BadRequestException,
      );
    });

    it('texto que não é URL: 400', () => {
      expect(() => registry.marketplaceFor('isso não é url', 'SHOPEE')).toThrow(
        BadRequestException,
      );
    });
  });

  describe('providers reais do módulo (sanity check)', () => {
    it('cada provider declara um marketplace único, sem duplicar nem faltar', () => {
      const seen = new Map<Marketplace, string>();

      for (const providerClass of MARKETPLACE_PROVIDER_CLASSES) {
        const marketplace = (providerClass as unknown as { marketplace?: Marketplace }).marketplace;

        expect(marketplace).toBeTruthy();

        const owner = seen.get(marketplace as Marketplace);
        expect(owner).toBeUndefined();
        seen.set(marketplace as Marketplace, providerClass.name);
      }

      expect(seen.size).toBe(MARKETPLACE_PROVIDER_CLASSES.length);
    });

    it('todos os providers reais registram no onModuleInit sem erro', () => {
      const instances = MARKETPLACE_PROVIDER_CLASSES.map(
        (ProviderClass) => Object.create(ProviderClass.prototype) as MarketplaceProvider,
      );
      const registry = new MarketplaceProviderRegistry(instances);

      expect(() => registry.onModuleInit()).not.toThrow();
    });
  });
});

describe('MarketplaceProviderRegistry.detect (#207)', () => {
  function withHost(marketplace: Marketplace, host: string): MarketplaceProvider {
    const provider = fakeProvider(marketplace);
    provider.acceptsTargetUrl = (url: URL) => url.hostname === host;
    return provider;
  }

  function registryOf(...providers: MarketplaceProvider[]): MarketplaceProviderRegistry {
    const registry = new MarketplaceProviderRegistry(providers);
    registry.onModuleInit();
    return registry;
  }

  it('devolve o marketplace do provider que aceita o host', () => {
    const registry = registryOf(
      withHost('AMAZON', 'www.amazon.com.br'),
      withHost('EBAY', 'www.ebay.com'),
    );
    expect(registry.detect(new URL('https://www.ebay.com/itm/1'))).toBe('EBAY');
    expect(registry.detect(new URL('https://www.amazon.com.br/dp/X'))).toBe('AMAZON');
  });

  it('loja desconhecida e domínio parecido viram null', () => {
    const registry = registryOf(withHost('AMAZON', 'www.amazon.com.br'));
    expect(registry.detect(new URL('https://www.amazon.com.br.evil.com/dp/X'))).toBeNull();
    expect(registry.detect(new URL('https://outra-loja.com/p'))).toBeNull();
  });

  it('ambíguo (dois providers aceitam o host) e provider sem allow-list viram null', () => {
    const ambiguous = registryOf(withHost('AMAZON', 'x.com'), withHost('EBAY', 'x.com'));
    expect(ambiguous.detect(new URL('https://x.com/p'))).toBeNull();

    const noAllowList = registryOf(fakeProvider('AWIN_OUTRAS'));
    expect(noAllowList.detect(new URL('https://x.com/p'))).toBeNull();
  });

  it('com os providers reais, hosts oficiais são detectados e o domínio parecido não', () => {
    // Providers reais sem dependências de construtor ficam fora; aqui só a Amazon (regex ancorada).
    const registry = registryOf(new AmazonProvider());
    expect(registry.detect(new URL('https://www.amazon.com.br/dp/B000TEST'))).toBe('AMAZON');
    expect(registry.detect(new URL('https://amazon.com.br.evil.com/dp/B000TEST'))).toBeNull();
  });
});
