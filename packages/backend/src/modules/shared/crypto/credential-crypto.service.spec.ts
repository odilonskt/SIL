import { InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, randomBytes, scryptSync } from 'crypto';
import { CredentialCryptoService } from './credential-crypto.service';

const mockScrypt = jest.fn();
const mockHkdf = jest.fn();
jest.mock('crypto', () => {
  const actual = jest.requireActual('crypto');
  return {
    ...actual,
    scryptSync: (...args: unknown[]) => {
      mockScrypt(...args);
      return actual.scryptSync(...args);
    },
    hkdfSync: (...args: unknown[]) => {
      mockHkdf(...args);
      return actual.hkdfSync(...args);
    },
  };
});

// Chaves sintéticas geradas no teste.
const KEY_A = randomBytes(32).toString('hex');
const KEY_B = randomBytes(32).toString('hex');

function service(env: Record<string, string | undefined>) {
  return new CredentialCryptoService({ get: (k: string) => env[k] } as unknown as ConfigService);
}

// Formato antigo: sem prefixo, chave por scrypt com o salt antigo.
function legacyEncrypt(secret: string, plaintext: string): string {
  const key = scryptSync(secret, 'feedback-pro-social-connection-credential', 32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('hex')).join(':');
}

describe('CredentialCryptoService (#34)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('encrypt emite v1: com IV de 12 bytes e IV diferente a cada chamada', () => {
    const svc = service({ CREDENTIAL_ENCRYPTION_KEY: KEY_A });
    const [a, b] = [svc.encrypt('segredo'), svc.encrypt('segredo')];
    expect(a.startsWith('v1:')).toBe(true);
    expect(a.split(':')[1]).toHaveLength(24);
    expect(a).not.toBe(b);
  });

  it('ida e volta, inclusive com acentos', () => {
    const svc = service({ CREDENTIAL_ENCRYPTION_KEY: KEY_A });
    expect(svc.decrypt(svc.encrypt('açúcar-123'))).toBe('açúcar-123');
  });

  it('deriva a chave uma vez, não a cada chamada', () => {
    const svc = service({ CREDENTIAL_ENCRYPTION_KEY: KEY_A });
    for (let i = 0; i < 100; i++) svc.decrypt(svc.encrypt('x'));
    expect(mockHkdf).toHaveBeenCalledTimes(1);
    expect(mockScrypt).toHaveBeenCalledTimes(1);
  });

  it('lê o formato antigo (sem prefixo) e o marca para regravar', () => {
    const svc = service({ CREDENTIAL_ENCRYPTION_KEY: KEY_A });
    const old = legacyEncrypt(KEY_A, 'token-antigo');
    expect(svc.decrypt(old)).toBe('token-antigo');
    expect(svc.needsRewrite(old)).toBe(true);
    expect(svc.needsRewrite(svc.encrypt('x'))).toBe(false);
  });

  it('valor adulterado falha em v1 e no formato antigo', () => {
    const svc = service({ CREDENTIAL_ENCRYPTION_KEY: KEY_A });
    for (const value of [svc.encrypt('x'), legacyEncrypt(KEY_A, 'x')]) {
      const parts = value.split(':');
      const last = parts.length - 1;
      parts[last] = (parts[last][0] === '0' ? '1' : '0') + parts[last].slice(1);
      expect(() => svc.decrypt(parts.join(':'))).toThrow(InternalServerErrorException);
    }
  });

  it('rotação: a chave anterior ainda decifra v1 e antigo; encrypt usa só a atual', () => {
    const v1 = service({ CREDENTIAL_ENCRYPTION_KEY: KEY_A }).encrypt('um');
    const old = legacyEncrypt(KEY_A, 'dois');
    const rotating = service({
      CREDENTIAL_ENCRYPTION_KEY: KEY_B,
      CREDENTIAL_ENCRYPTION_KEY_PREVIOUS: KEY_A,
    });
    expect(rotating.decrypt(v1)).toBe('um');
    expect(rotating.decrypt(old)).toBe('dois');
    expect(rotating.needsRewrite(v1)).toBe(true); // v1 da chave anterior também precisa regravar
    const fresh = rotating.encrypt('tres');
    expect(service({ CREDENTIAL_ENCRYPTION_KEY: KEY_B }).decrypt(fresh)).toBe('tres');
    expect(() => service({ CREDENTIAL_ENCRYPTION_KEY: KEY_A }).decrypt(fresh)).toThrow();
  });

  it('chave desconhecida falha sem vazar chave nem texto', () => {
    const value = service({ CREDENTIAL_ENCRYPTION_KEY: KEY_A }).encrypt('texto-secreto');
    let message = '';
    try {
      service({ CREDENTIAL_ENCRYPTION_KEY: KEY_B }).decrypt(value);
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).not.toBe('');
    for (const leaked of [KEY_A, KEY_B, 'texto-secreto']) expect(message).not.toContain(leaked);
  });

  it.each(['', 'abc', 'v1:aa:bb', 'v1:aa:bb:cc:dd'])('formato inválido %j é recusado', (bad) => {
    expect(() => service({ CREDENTIAL_ENCRYPTION_KEY: KEY_A }).decrypt(bad)).toThrow(
      /formato inválido/,
    );
  });

  it('sem chave continua lançando InternalServerErrorException', () => {
    const svc = service({});
    expect(() => svc.encrypt('x')).toThrow(InternalServerErrorException);
    expect(() => svc.decrypt('v1:aa:bb:cc')).toThrow(InternalServerErrorException);
  });
});
