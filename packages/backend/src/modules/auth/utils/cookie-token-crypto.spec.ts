import * as nodeCrypto from 'crypto';
import { openToken, sealToken } from './cookie-token-crypto';

jest.mock('crypto', () => {
  const actual = jest.requireActual('crypto');
  return { ...actual, scryptSync: jest.fn(actual.scryptSync) };
});

const KEY = 'k'.repeat(32);
const JWT = 'aaa.bbb.ccc';

describe('cookie-token-crypto', () => {
  it('deriva a chave por scrypt uma vez por segredo e mantém o formato antigo', () => {
    const scrypt = nodeCrypto.scryptSync as unknown as jest.Mock;
    const secret = 'cache-test-'.padEnd(32, 'z');
    scrypt.mockClear();

    const sealed = [sealToken(JWT, secret), sealToken(JWT, secret)];
    sealed.forEach((s) => expect(openToken(s, secret)).toBe(JWT));
    expect(scrypt).toHaveBeenCalledTimes(1);

    // Formato legado (e1. + base64url(iv|tag|dados), chave = scrypt(secret, salt fixa)) continua abrindo.
    const legacyKey = jest
      .requireActual<typeof nodeCrypto>('crypto')
      .scryptSync(secret, 'sil-jwt-cookie-encryption', 32);
    const iv = nodeCrypto.randomBytes(12);
    const c = nodeCrypto.createCipheriv('aes-256-gcm', legacyKey, iv);
    const data = Buffer.concat([c.update(JWT, 'utf8'), c.final()]);
    const legacy = 'e1.' + Buffer.concat([iv, c.getAuthTag(), data]).toString('base64url');
    expect(openToken(legacy, secret)).toBe(JWT);

    // Outra chave deriva a sua própria (não reaproveita a primeira).
    expect(openToken(sealed[0], 'outra-'.padEnd(32, 'y'))).toBeUndefined();
    expect(scrypt).toHaveBeenCalledTimes(2);
  });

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
    // cookie-parser entrega objeto para `j:{...}`; não pode virar 500
    expect(openToken({ x: 1 }, KEY)).toBeUndefined();
    expect(openToken({ x: 1 })).toBeUndefined();
  });

  it('sem chave (dev/test) mantém o token como está', () => {
    expect(sealToken(JWT)).toBe(JWT);
    expect(openToken(JWT)).toBe(JWT);
  });
});
