import { NotImplementedException } from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import { MarketplaceProvider } from './interfaces/marketplace-provider.interface';
import { MarketplaceProviderRegistry } from './marketplace-provider.registry';
import { MARKETPLACE_PROVIDER_CLASSES } from './marketplace.module';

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
