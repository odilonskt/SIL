import { currencyExponent, minorToMajor } from './currency';

describe('currency', () => {
  it.each([
    ['jpy', 0],
    ['KRW', 0],
    ['bhd', 3],
    ['KWD', 3],
    ['usd', 2],
    ['brl', 2],
    ['eur', 2],
  ])('expoente de %s é %i', (currency, exponent) => {
    expect(currencyExponent(currency)).toBe(exponent);
  });

  it('JPY não divide por 100', () => {
    expect(minorToMajor(3000, 'jpy')).toBe(3000);
  });

  it('BHD tem 3 casas', () => {
    expect(minorToMajor(1500, 'bhd')).toBe(1.5);
  });

  it('USD/BRL usam 2 casas', () => {
    expect(minorToMajor(1990, 'usd')).toBe(19.9);
  });
});
