import { discountPct, evaluateOffer } from './offer-evaluation';
import { OfferFacts } from './monitor.types';

const facts: OfferFacts = {
  marketplace: 'SHOPEE',
  title: 'Perfume Importado 100ml',
  price: 70,
  originalPrice: 100,
};
const open = { stores: [], keywords: [], minDiscountPct: 0 };

describe('discountPct', () => {
  it('calcula o desconto inteiro', () => {
    expect(discountPct(70, 100)).toBe(30);
    expect(discountPct(66.67, 100)).toBe(33);
  });

  it.each([
    [undefined, 100],
    [70, undefined],
    [100, 100],
    [120, 100],
    [0, 100],
    [-5, 100],
    [Number.NaN, 100],
    [70, Number.POSITIVE_INFINITY],
  ])('sem desconto confiável quando price=%p e original=%p', (price, original) => {
    expect(discountPct(price, original)).toBeNull();
  });
});

describe('evaluateOffer', () => {
  it('passa sem filtros', () => {
    expect(evaluateOffer(facts, open)).toEqual({ ok: true, discountPct: 30 });
  });

  it('recusa loja fora da lista, e vazia aceita qualquer uma', () => {
    expect(evaluateOffer(facts, { ...open, stores: ['AMAZON'] })).toEqual({
      ok: false,
      reason: 'STORE_NOT_ACCEPTED',
    });
    expect(evaluateOffer(facts, { ...open, stores: ['SHOPEE', 'AMAZON'] }).ok).toBe(true);
  });

  it('palavra-chave ignora maiúscula e acento', () => {
    expect(evaluateOffer(facts, { ...open, keywords: ['PERFUME'] }).ok).toBe(true);
    expect(
      evaluateOffer({ ...facts, title: 'Tênis Corrida' }, { ...open, keywords: ['tenis'] }).ok,
    ).toBe(true);
    expect(evaluateOffer(facts, { ...open, keywords: ['celular', 'tenis'] })).toEqual({
      ok: false,
      reason: 'NO_KEYWORD_MATCH',
    });
  });

  it('desconto mínimo: aceita no limite, recusa abaixo', () => {
    expect(evaluateOffer(facts, { ...open, minDiscountPct: 30 }).ok).toBe(true);
    expect(evaluateOffer(facts, { ...open, minDiscountPct: 31 })).toEqual({
      ok: false,
      reason: 'BELOW_MIN_DISCOUNT',
    });
  });

  it('sem os dois preços o desconto mínimo reprova (nunca inventa desconto)', () => {
    const noOriginal = { ...facts, originalPrice: undefined };
    expect(evaluateOffer(noOriginal, { ...open, minDiscountPct: 10 })).toEqual({
      ok: false,
      reason: 'BELOW_MIN_DISCOUNT',
    });
    expect(evaluateOffer(noOriginal, open)).toEqual({ ok: true, discountPct: null });
  });

  it('a loja é checada antes da palavra-chave e do desconto', () => {
    const result = evaluateOffer(facts, {
      stores: ['AMAZON'],
      keywords: ['x'],
      minDiscountPct: 90,
    });
    expect(result).toEqual({ ok: false, reason: 'STORE_NOT_ACCEPTED' });
  });
});
