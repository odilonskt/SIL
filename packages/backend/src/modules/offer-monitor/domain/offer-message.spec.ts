import { composeOfferText } from './offer-message';

describe('composeOfferText', () => {
  const facts = {
    marketplace: 'SHOPEE',
    title: 'Fone Bluetooth',
    price: 99.9,
    originalPrice: 149.9,
    verifiedOriginalPrice: 149.9,
  };

  it('título, preço com desconto e link, nessa ordem', () => {
    const text = composeOfferText(facts, 'https://sil.app/r/abc');
    const lines = text.split('\n');
    expect(lines[0]).toBe('Fone Bluetooth');
    expect(lines[1]).toMatch(/^Por R\$\s99,90 \(de R\$\s149,90, -33%\)$/);
    expect(lines[2]).toBe('https://sil.app/r/abc');
  });

  it('sem desconto confiável mostra só o preço atual', () => {
    const unverified = { ...facts, verifiedOriginalPrice: undefined };
    const lines = composeOfferText(unverified, 'https://sil.app/r/abc').split('\n');
    expect(lines[1]).toMatch(/^Por R\$\s99,90$/);
  });

  it('sem preço pula a linha de preço', () => {
    const text = composeOfferText({ marketplace: 'SHOPEE', title: 'Produto' }, 'https://x');
    expect(text).toBe('Produto\nhttps://x');
  });

  it('título gigante é cortado e espaços repetidos viram um', () => {
    const title = `${'palavra '.repeat(60)}`;
    const first = composeOfferText({ marketplace: 'X', title }, 'https://x').split('\n')[0] ?? '';
    expect(first.length).toBeLessThanOrEqual(150);
    expect(first.endsWith('…')).toBe(true);
    expect(first).not.toMatch(/\s{2,}/);
  });

  it('moeda desconhecida não quebra', () => {
    const text = composeOfferText({ ...facts, currency: 'ZZZ!' }, 'https://x');
    expect(text).toContain('ZZZ! 99.90');
  });

  it('é determinística', () => {
    expect(composeOfferText(facts, 'https://x')).toBe(composeOfferText(facts, 'https://x'));
  });
});
