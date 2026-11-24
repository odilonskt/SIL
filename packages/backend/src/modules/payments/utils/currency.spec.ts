import { currencyExponent, majorToMinor, minorToMajor } from './currency';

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
    expect(majorToMinor(3000, 'jpy')).toBe(3000);
  });

  it('BHD tem 3 casas', () => {
    expect(minorToMajor(1500, 'bhd')).toBe(1.5);
    expect(majorToMinor(1.5, 'bhd')).toBe(1500);
  });

  it('USD/BRL usam 2 casas e arredondam sem erro de ponto flutuante', () => {
    expect(minorToMajor(1990, 'usd')).toBe(19.9);
    expect(majorToMinor(19.9, 'brl')).toBe(1990);
    expect(majorToMinor(0.29, 'brl')).toBe(29);
  });
});
