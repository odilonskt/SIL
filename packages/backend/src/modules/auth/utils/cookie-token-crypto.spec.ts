import { openToken, sealToken } from './cookie-token-crypto';

const KEY = 'k'.repeat(32);
const JWT = 'aaa.bbb.ccc';

describe('cookie-token-crypto', () => {
  it('cifra e decifra, e o cookie não contém o JWT em claro', () => {
    const sealed = sealToken(JWT, KEY);
    expect(sealed).not.toContain(JWT);
    expect(openToken(sealed, KEY)).toBe(JWT);
  });

  it('rejeita cookie adulterado, de outra chave ou sem cifra', () => {
    const sealed = sealToken(JWT, KEY);
    expect(openToken(sealed.slice(0, -2) + 'AA', KEY)).toBeUndefined();
    expect(openToken(sealed, 'x'.repeat(32))).toBeUndefined();
    expect(openToken(JWT, KEY)).toBeUndefined();
    expect(openToken(undefined, KEY)).toBeUndefined();
  });

  it('sem chave (dev/test) mantém o token como está', () => {
    expect(sealToken(JWT)).toBe(JWT);
    expect(openToken(JWT)).toBe(JWT);
  });
});
