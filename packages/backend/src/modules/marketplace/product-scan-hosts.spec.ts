import { readdirSync } from 'fs';
import { join } from 'path';
import { MarketplaceProvider } from './interfaces/marketplace-provider.interface';
import { PRODUCT_SCAN_HOSTS } from './product-scan-hosts';

type ProviderClass = (new (dep: never) => MarketplaceProvider) & { marketplace: string };

/** Todo provider real da pasta (construtores só guardam dependências), por loja. */
function providersByMarketplace(): Map<string, MarketplaceProvider> {
  const dir = join(__dirname, 'providers');
  const out = new Map<string, MarketplaceProvider>();
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.provider.ts'))) {
    const mod = require(join(dir, file)) as Record<string, unknown>; // eslint-disable-line @typescript-eslint/no-var-requires
    for (const value of Object.values(mod)) {
      const cls = value as ProviderClass;
      if (typeof cls === 'function' && typeof cls.marketplace === 'string') {
        out.set(cls.marketplace, new cls({} as never));
      }
    }
  }
  return out;
}

describe('PRODUCT_SCAN_HOSTS (BR-MON-006: lista exata de hosts por loja)', () => {
  const providers = providersByMarketplace();

  it('só hostnames exatos em minúsculas: sem curinga, ponto inicial, porta, caminho ou duplicata', () => {
    for (const [marketplace, { pages, images }] of Object.entries(PRODUCT_SCAN_HOSTS)) {
      for (const list of [pages, images]) {
        expect(new Set(list).size).toBe(list.length);
        for (const host of list) {
          expect({ marketplace, host, ok: /^[a-z0-9]+([.-][a-z0-9]+)+$/.test(host) }).toEqual({
            marketplace,
            host,
            ok: true,
          });
        }
      }
      expect(pages.length).toBeGreaterThan(0);
    }
  });

  it('CADA host de `pages` é aceito pelo acceptsTargetUrl do provider da loja (sem deriva)', () => {
    for (const [marketplace, { pages }] of Object.entries(PRODUCT_SCAN_HOSTS)) {
      const provider = providers.get(marketplace);
      expect({ marketplace, provider: provider !== undefined }).toEqual({
        marketplace,
        provider: true,
      });
      for (const host of pages) {
        expect({
          marketplace,
          host,
          accepted: provider?.acceptsTargetUrl?.(new URL(`https://${host}/`)),
        }).toEqual({ marketplace, host, accepted: true });
      }
    }
  });

  it('toda loja cujo provider tem acceptsTargetUrl está no mapa, salvo as listadas aqui (não são lidas)', () => {
    const withoutEntry = [...providers.entries()]
      .filter(([m, p]) => typeof p.acceptsTargetUrl === 'function' && !(m in PRODUCT_SCAN_HOSTS))
      .map(([m]) => m);
    expect(withoutEntry).toEqual([]);
  });

  it('CDNs de imagem: só as conhecidas, e só nas lojas dona delas', () => {
    const withImages = Object.entries(PRODUCT_SCAN_HOSTS)
      .filter(([, h]) => h.images.length > 0)
      .map(([m, h]) => [m, h.images]);
    expect(withImages).toEqual([
      ['MERCADO_LIVRE', ['http2.mlstatic.com']],
      ['AMAZON', ['m.media-amazon.com', 'images-na.ssl-images-amazon.com']],
      ['ALIEXPRESS', ['ae01.alicdn.com']],
    ]);
  });
});
