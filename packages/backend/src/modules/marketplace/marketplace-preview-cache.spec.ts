import { Marketplace } from '../../../generated/prisma/client';
import { PreviewCache, previewCacheKey } from './marketplace-preview-cache';

const ML = 'MERCADO_LIVRE' as Marketplace;
const AMAZON = 'AMAZON' as Marketplace;

describe('previewCacheKey', () => {
  it('ignora hash, barra final, params de rastreio, ordem dos params e caixa do host', () => {
    const a = previewCacheKey(
      ML,
      'https://Produto.MercadoLivre.com.br/MLB-1/?b=2&a=1&utm_source=x#frag',
    );
    const b = previewCacheKey(ML, 'https://produto.mercadolivre.com.br/MLB-1?a=1&b=2');
    expect(a).toBe(b);
  });

  it('separa por marketplace e por parâmetro que muda o produto', () => {
    expect(previewCacheKey(ML, 'https://x.com/p?id=1')).not.toBe(
      previewCacheKey(AMAZON, 'https://x.com/p?id=1'),
    );
    expect(previewCacheKey(ML, 'https://x.com/p?id=1')).not.toBe(
      previewCacheKey(ML, 'https://x.com/p?id=2'),
    );
  });

  it('URL não parseável não lança', () => {
    expect(previewCacheKey(ML, 'não é url')).toBe(`${ML}|não é url`);
  });
});

describe('PreviewCache', () => {
  it('devolve o valor dentro do TTL e expira depois', () => {
    let now = 1_000;
    const cache = new PreviewCache<string>(60_000, 10, () => now);
    cache.set('k', 'v');
    expect(cache.get('k')).toBe('v');
    now += 59_999;
    expect(cache.get('k')).toBe('v');
    now += 2;
    expect(cache.get('k')).toBeUndefined();
  });

  it('respeita o teto de entradas descartando a mais antiga', () => {
    const cache = new PreviewCache<number>(60_000, 2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')).toBe(2);
    expect(cache.get('c')).toBe(3);
  });
});
