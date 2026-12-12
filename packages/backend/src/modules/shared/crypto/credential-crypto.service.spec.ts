import { InternalServerErrorException } from '@nestjs/common';
import * as nodeCrypto from 'crypto';
import { CredentialCryptoService } from './credential-crypto.service';

jest.mock('crypto', () => {
  const actual = jest.requireActual('crypto');
  return { ...actual, scryptSync: jest.fn(actual.scryptSync) };
});

const SECRET = 'synthetic-credential-key-0123456789abcdef';
const scrypt = nodeCrypto.scryptSync as unknown as jest.Mock;

const build = (secret: string | undefined = SECRET) => {
  const config = { get: jest.fn(() => secret) };
  return { service: new CredentialCryptoService(config as never), config };
};

describe('CredentialCryptoService', () => {
  beforeEach(() => scrypt.mockClear());

  it('cifra e decifra, e roda scrypt uma vez por chave', () => {
    const { service } = build();
    const a = service.encrypt('token-1');
    const b = service.encrypt('token-1');
    expect(a).not.toBe(b); // IV aleatório
    expect(service.decrypt(a)).toBe('token-1');
    expect(service.decrypt(b)).toBe('token-1');
    expect(scrypt).toHaveBeenCalledTimes(1);
  });

  it('abre dado gravado no formato atual (iv:tag:dados em hex, salt fixa)', () => {
    const key = jest
      .requireActual<typeof nodeCrypto>('crypto')
      .scryptSync(SECRET, 'feedback-pro-social-connection-credential', 32);
    const iv = nodeCrypto.randomBytes(12);
    const c = nodeCrypto.createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([c.update('legado', 'utf8'), c.final()]);
    const stored = [iv, c.getAuthTag(), data].map((x) => x.toString('hex')).join(':');
    expect(build().service.decrypt(stored)).toBe('legado');
  });

  it('a chave nova (config mudou) deriva de novo e não abre dado da chave antiga', () => {
    const { service, config } = build();
    const stored = service.encrypt('segredo');
    config.get.mockReturnValue('another-synthetic-key-0123456789abcdef');
    expect(() => service.decrypt(stored)).toThrow();
    expect(scrypt).toHaveBeenCalledTimes(2);
  });

  it('sem chave configurada recusa operar', () => {
    const { service } = build('');
    expect(() => service.encrypt('x')).toThrow(InternalServerErrorException);
    expect(scrypt).not.toHaveBeenCalled();
  });
});
