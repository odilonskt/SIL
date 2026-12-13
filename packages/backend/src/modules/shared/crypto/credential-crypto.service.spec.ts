import { InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodeCrypto from 'crypto';
import { CredentialCryptoService } from './credential-crypto.service';

jest.mock('crypto', () => {
  const actual = jest.requireActual('crypto');
  return { ...actual, scryptSync: jest.fn(actual.scryptSync) };
});

const KEY_A = 'synthetic-credential-key-A-0123456789abcdef';
const KEY_B = 'synthetic-credential-key-B-0123456789abcdef';
const SALT = 'feedback-pro-social-connection-credential';

const build = (env: Record<string, string | undefined>) =>
  new CredentialCryptoService({ get: (k: string) => env[k] } as unknown as ConfigService);

/** Cifra no formato legado (iv:tag:dados) como a versão anterior do serviço fazia. */
const legacyEncrypt = (plaintext: string, secret: string): string => {
  const iv = nodeCrypto.randomBytes(12);
  const cipher = nodeCrypto.createCipheriv(
    'aes-256-gcm',
    jest.requireActual<typeof nodeCrypto>('crypto').scryptSync(secret, SALT, 32),
    iv,
  );
  const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('hex')).join(':');
};

describe('CredentialCryptoService', () => {
  const scryptMock = nodeCrypto.scryptSync as unknown as jest.Mock;
  beforeEach(() => scryptMock.mockClear());

  it('round trip: cifra no formato v1 e decifra', () => {
    const svc = build({ CREDENTIAL_ENCRYPTION_KEY: KEY_A });
    const ct = svc.encrypt('bot-token-123');
    expect(ct.startsWith('v1:')).toBe(true);
    expect(ct.split(':')).toHaveLength(4);
    expect(ct).not.toContain('bot-token-123');
    expect(svc.decrypt(ct)).toBe('bot-token-123');
  });

  it('IV aleatório: o mesmo texto gera cifras diferentes', () => {
    const svc = build({ CREDENTIAL_ENCRYPTION_KEY: KEY_A });
    expect(svc.encrypt('x')).not.toBe(svc.encrypt('x'));
  });

  it('decifra o formato legado de 3 partes com a chave atual', () => {
    const legacy = legacyEncrypt('token-legado', KEY_A);
    expect(legacy.split(':')).toHaveLength(3);
    expect(build({ CREDENTIAL_ENCRYPTION_KEY: KEY_A }).decrypt(legacy)).toBe('token-legado');
  });

  it('rotação: cifrado com a chave antiga decifra via PREVIOUS (v1 e legado)', () => {
    const v1 = build({ CREDENTIAL_ENCRYPTION_KEY: KEY_A }).encrypt('segredo');
    const legacy = legacyEncrypt('segredo-legado', KEY_A);
    const rotated = build({
      CREDENTIAL_ENCRYPTION_KEY: KEY_B,
      CREDENTIAL_ENCRYPTION_KEY_PREVIOUS: KEY_A,
    });
    expect(rotated.decrypt(v1)).toBe('segredo');
    expect(rotated.decrypt(legacy)).toBe('segredo-legado');
    expect(rotated.decrypt(rotated.encrypt('novo'))).toBe('novo');
  });

  it('sem PREVIOUS a chave antiga não decifra mais', () => {
    const ct = build({ CREDENTIAL_ENCRYPTION_KEY: KEY_A }).encrypt('segredo');
    expect(() => build({ CREDENTIAL_ENCRYPTION_KEY: KEY_B }).decrypt(ct)).toThrow(
      InternalServerErrorException,
    );
  });

  it('chave errada falha com mensagem fixa, sem vazar segredo nem texto claro', () => {
    const ct = build({ CREDENTIAL_ENCRYPTION_KEY: KEY_A }).encrypt('texto-secreto');
    let message = '';
    try {
      build({ CREDENTIAL_ENCRYPTION_KEY: KEY_B }).decrypt(ct);
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toBe('Credencial armazenada não pôde ser decifrada');
    expect(message).not.toContain('texto-secreto');
    expect(message).not.toContain(KEY_A);
  });

  it('tag adulterada falha (v1 e legado)', () => {
    const svc = build({ CREDENTIAL_ENCRYPTION_KEY: KEY_A });
    const tamper = (parts: string[], tagIdx: number) => {
      const copy = [...parts];
      const tag = copy[tagIdx];
      copy[tagIdx] = (tag[0] === '0' ? '1' : '0') + tag.slice(1);
      return copy.join(':');
    };
    expect(() => svc.decrypt(tamper(svc.encrypt('x').split(':'), 2))).toThrow(
      'Credencial armazenada não pôde ser decifrada',
    );
    expect(() => svc.decrypt(tamper(legacyEncrypt('x', KEY_A).split(':'), 1))).toThrow(
      'Credencial armazenada não pôde ser decifrada',
    );
  });

  it('dados adulterados falham', () => {
    const svc = build({ CREDENTIAL_ENCRYPTION_KEY: KEY_A });
    const parts = svc.encrypt('abcdef').split(':');
    parts[3] = (parts[3][0] === '0' ? '1' : '0') + parts[3].slice(1);
    expect(() => svc.decrypt(parts.join(':'))).toThrow(InternalServerErrorException);
  });

  it.each([
    '',
    'lixo',
    'a:b',
    'v2:' + '0'.repeat(24) + ':' + '0'.repeat(32) + ':00',
    'v1:' + '0'.repeat(24) + ':' + '0'.repeat(8) + ':00', // tag curta
    '0'.repeat(24) + ':' + '0'.repeat(32) + ':zz',
  ])('formato inválido %j é recusado com mensagem fixa', (value) => {
    expect(() => build({ CREDENTIAL_ENCRYPTION_KEY: KEY_A }).decrypt(value)).toThrow(
      'Credencial armazenada em formato inválido',
    );
  });

  it('sem chave configurada, encrypt e decrypt falham com 500 e mensagem fixa', () => {
    const svc = build({});
    expect(() => svc.encrypt('x')).toThrow(/CREDENTIAL_ENCRYPTION_KEY não configurada/);
    const ct = build({ CREDENTIAL_ENCRYPTION_KEY: KEY_A }).encrypt('x');
    expect(() => svc.decrypt(ct)).toThrow(/CREDENTIAL_ENCRYPTION_KEY não configurada/);
  });

  it('scrypt roda uma vez por segredo, não por chamada', () => {
    const svc = build({
      CREDENTIAL_ENCRYPTION_KEY: KEY_B,
      CREDENTIAL_ENCRYPTION_KEY_PREVIOUS: KEY_A,
    });
    const ct = svc.encrypt('x');
    for (let i = 0; i < 50; i++) {
      svc.decrypt(svc.encrypt(`v${i}`));
      svc.decrypt(ct);
    }
    expect(scryptMock).toHaveBeenCalledTimes(1); // só a chave atual: tudo abriu na primeira tentativa
    svc.decrypt(legacyEncrypt('y', KEY_A)); // força a derivação da PREVIOUS
    for (let i = 0; i < 20; i++) svc.decrypt(legacyEncrypt('y', KEY_A));
    expect(scryptMock).toHaveBeenCalledTimes(2);
  });

  describe('needsReencrypt', () => {
    it('false para v1 cifrado com a chave atual', () => {
      const svc = build({ CREDENTIAL_ENCRYPTION_KEY: KEY_A });
      expect(svc.needsReencrypt(svc.encrypt('x'))).toBe(false);
    });
    it('true para o formato legado, mesmo com a chave atual', () => {
      const svc = build({ CREDENTIAL_ENCRYPTION_KEY: KEY_A });
      expect(svc.needsReencrypt(legacyEncrypt('x', KEY_A))).toBe(true);
    });
    it('true para v1 que só abre com a chave anterior; false depois de regravar', () => {
      const old = build({ CREDENTIAL_ENCRYPTION_KEY: KEY_A }).encrypt('x');
      const rotated = build({
        CREDENTIAL_ENCRYPTION_KEY: KEY_B,
        CREDENTIAL_ENCRYPTION_KEY_PREVIOUS: KEY_A,
      });
      expect(rotated.needsReencrypt(old)).toBe(true);
      expect(rotated.needsReencrypt(rotated.encrypt(rotated.decrypt(old)))).toBe(false);
    });
    it('lança se o valor não abre com nenhuma chave', () => {
      const ct = build({ CREDENTIAL_ENCRYPTION_KEY: KEY_A }).encrypt('x');
      expect(() => build({ CREDENTIAL_ENCRYPTION_KEY: KEY_B }).needsReencrypt(ct)).toThrow(
        InternalServerErrorException,
      );
    });
  });
});
