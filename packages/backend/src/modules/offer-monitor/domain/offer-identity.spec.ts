import {
  extractUrls,
  isDuplicateWithin,
  normalizeOfferUrl,
  offerDedupeHash,
} from './offer-identity';

describe('extractUrls', () => {
  it('acha links no meio do texto e tira a pontuação colada', () => {
    const text = 'Olha isso (https://shope.ee/abc123), e também https://www.amazon.com.br/dp/B0X!';
    expect(extractUrls(text, 5)).toEqual([
      'https://shope.ee/abc123',
      'https://www.amazon.com.br/dp/B0X',
    ]);
  });

  it('não repete e respeita o máximo', () => {
    const text = 'https://a.com/1 https://a.com/1 https://a.com/2 https://a.com/3';
    expect(extractUrls(text, 2)).toEqual(['https://a.com/1', 'https://a.com/2']);
  });

  it('ignora texto sem link, esquema que não é http(s) e link gigante', () => {
    expect(extractUrls('bom dia, sem link', 5)).toEqual([]);
    expect(extractUrls('ftp://x.com/a javascript:alert(1)', 5)).toEqual([]);
    expect(extractUrls(`https://a.com/${'x'.repeat(3000)}`, 5)).toEqual([]);
  });

  it('é linear: entrada enorme sem espaços não trava (ReDoS)', () => {
    const started = Date.now();
    extractUrls(`https://${'a'.repeat(200_000)}`, 5);
    expect(Date.now() - started).toBeLessThan(500);
  });
});

describe('normalizeOfferUrl', () => {
  it('tira rastreadores, fragmento, credencial e barra final, e ordena os parâmetros', () => {
    expect(
      normalizeOfferUrl('https://User:Pass@WWW.Loja.com/p/123/?utm_source=x&b=2&a=1&fbclid=z#topo'),
    ).toBe('https://www.loja.com/p/123?a=1&b=2');
  });

  it('tira tag de afiliado de terceiros (o mesmo produto com outra tag é a mesma oferta)', () => {
    expect(normalizeOfferUrl('https://www.amazon.com.br/dp/B0X?tag=fulano-20')).toBe(
      'https://www.amazon.com.br/dp/B0X',
    );
  });

  it('mantém o que identifica o produto', () => {
    expect(normalizeOfferUrl('https://loja.com/item?id=77')).toBe('https://loja.com/item?id=77');
  });

  it('recusa o que não é http(s) válido', () => {
    expect(normalizeOfferUrl('not a url')).toBeNull();
    expect(normalizeOfferUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeOfferUrl('file:///etc/passwd')).toBeNull();
  });
});

describe('offerDedupeHash', () => {
  it('mesmo produto com rastreadores diferentes => mesmo hash', () => {
    expect(offerDedupeHash('https://loja.com/p/1?utm_campaign=a')).toBe(
      offerDedupeHash('https://LOJA.com/p/1/?fbclid=b'),
    );
  });

  it('produtos diferentes => hashes diferentes, hex de 64', () => {
    const a = offerDedupeHash('https://loja.com/p/1');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(offerDedupeHash('https://loja.com/p/2'));
  });

  it('URL inválida => null', () => {
    expect(offerDedupeHash('???')).toBeNull();
  });
});

describe('isDuplicateWithin', () => {
  const now = new Date('2026-11-18T12:00:00Z');

  it('nunca visto não é duplicado', () => {
    expect(isDuplicateWithin(null, now, 24)).toBe(false);
  });

  it('dentro da janela é duplicado, a partir dela não', () => {
    expect(isDuplicateWithin(new Date('2026-11-17T12:00:01Z'), now, 24)).toBe(true);
    expect(isDuplicateWithin(new Date('2026-11-17T12:00:00Z'), now, 24)).toBe(false);
  });
});
