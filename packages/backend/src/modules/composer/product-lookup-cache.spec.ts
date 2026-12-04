import { ProductLookupCache } from './product-lookup-cache';

describe('ProductLookupCache', () => {
  afterEach(() => jest.restoreAllMocks());

  it('chave ignora fragmento e ordem da query', () => {
    const a = ProductLookupCache.keyFor('MERCADO_LIVRE', new URL('https://x.test/p?b=2&a=1#h'));
    const b = ProductLookupCache.keyFor('MERCADO_LIVRE', new URL('https://x.test/p?a=1&b=2'));
    expect(a).toBe(b);
  });

  it('expira após o TTL', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    const cache = new ProductLookupCache(100, 10);
    const loader = jest.fn().mockResolvedValue({ title: 'x' });
    await cache.get('k', loader);
    await cache.get('k', loader);
    expect(loader).toHaveBeenCalledTimes(1);
    now.mockReturnValue(1200);
    await cache.get('k', loader);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('respeita o máximo de entradas descartando as mais antigas', async () => {
    const cache = new ProductLookupCache(60_000, 2);
    const loader = jest.fn().mockResolvedValue({ title: 'x' });
    await cache.get('a', loader);
    await cache.get('b', loader);
    await cache.get('c', loader); // expulsa "a"
    await cache.get('b', loader); // ainda em cache
    expect(loader).toHaveBeenCalledTimes(3);
    await cache.get('a', loader);
    expect(loader).toHaveBeenCalledTimes(4);
  });
});
