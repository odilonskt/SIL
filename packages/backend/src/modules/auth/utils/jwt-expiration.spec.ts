import { DEFAULT_JWT_EXPIRATION, jwtExpirationToMs, resolveJwtExpiration } from './jwt-expiration';

describe('jwt-expiration', () => {
  it.each([
    ['30s', 30_000],
    ['30m', 1_800_000],
    ['1h', 3_600_000],
    ['7d', 604_800_000],
    ['2w', 1_209_600_000],
  ])('%s -> %d ms', (value, ms) => {
    expect(jwtExpirationToMs(value)).toBe(ms);
  });

  it('inválido lança', () => {
    expect(() => jwtExpirationToMs('abc')).toThrow(/JWT_EXPIRATION/);
    expect(() => jwtExpirationToMs('604800')).toThrow(/JWT_EXPIRATION/);
  });

  it('resolveJwtExpiration devolve valor e ms; ausente ou inválido cai no padrão de 7d', () => {
    expect(resolveJwtExpiration('1h')).toEqual({ value: '1h', ms: 3_600_000 });
    expect(resolveJwtExpiration(undefined)).toEqual({ value: '7d', ms: 604_800_000 });
    expect(resolveJwtExpiration('test-secret').value).toBe(DEFAULT_JWT_EXPIRATION);
  });
});
