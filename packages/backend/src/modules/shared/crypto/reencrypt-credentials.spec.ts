import { ConfigService } from '@nestjs/config';
import { createCipheriv, randomBytes, scryptSync } from 'crypto';
import { CredentialCryptoService } from './credential-crypto.service';
import { reencryptCredentials } from './reencrypt-credentials';

const KEY = randomBytes(32).toString('hex');
const crypto = new CredentialCryptoService({
  get: (k: string) => (k === 'CREDENTIAL_ENCRYPTION_KEY' ? KEY : undefined),
} as unknown as ConfigService);

// Formato antigo, gerado no teste.
function legacy(plaintext: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv(
    'aes-256-gcm',
    scryptSync(KEY, 'feedback-pro-social-connection-credential', 32),
    iv,
  );
  const data = Buffer.concat([c.update(plaintext, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('hex')).join(':');
}

type Row = { id: string; [col: string]: string | null };

// Prisma falso: três tabelas em memória; updateMany casa por id + valor lido.
function fakePrisma(tables: Record<string, Row[]>) {
  const delegate = (name: string) => ({
    findMany: jest.fn(async ({ where, cursor, take }: any) => {
      const col = Object.keys(where)[0];
      const rows = tables[name].filter((r) => r[col] !== null);
      const start = cursor ? rows.findIndex((r) => r.id === cursor.id) + 1 : 0;
      return rows.slice(start, start + take).map((r) => ({ ...r }));
    }),
    updateMany: jest.fn(async ({ where, data }: any) => {
      const row = tables[name].find((r) => r.id === where.id);
      const col = Object.keys(data)[0];
      if (!row || row[col] !== where[col]) return { count: 0 };
      row[col] = data[col];
      return { count: 1 };
    }),
  });
  return {
    user: delegate('user'),
    socialConnection: delegate('socialConnection'),
    marketplaceTag: delegate('marketplaceTag'),
  };
}

function seed(): Record<string, Row[]> {
  return {
    user: [
      { id: 'u1', twoFactorSecret: legacy('totp-1') },
      { id: 'u2', twoFactorSecret: null },
    ],
    socialConnection: [{ id: 's1', credential: legacy('bot-token') }],
    marketplaceTag: [{ id: 'm1', affiliateTag: crypto.encrypt('tag-ja-nova') }],
  };
}

describe('reencryptCredentials (#34)', () => {
  it('simulação conta o que seria regravado e não grava', async () => {
    const tables = seed();
    const before = JSON.stringify(tables);
    const prisma = fakePrisma(tables);
    const report = await reencryptCredentials(prisma as never, crypto, { apply: false });
    expect(report).toEqual({ scanned: 3, migrated: 2, failed: 0 });
    expect(JSON.stringify(tables)).toBe(before);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('--apply regrava as colunas em v1: sem perder o conteúdo, e a segunda execução reporta 0', async () => {
    const tables = seed();
    const prisma = fakePrisma(tables);
    expect(await reencryptCredentials(prisma as never, crypto, { apply: true })).toEqual({
      scanned: 3,
      migrated: 2,
      failed: 0,
    });
    expect(crypto.decrypt(tables.user[0].twoFactorSecret!)).toBe('totp-1');
    expect(crypto.decrypt(tables.socialConnection[0].credential!)).toBe('bot-token');
    expect(tables.user[0].twoFactorSecret!.startsWith('v1:')).toBe(true);
    expect(tables.socialConnection[0].credential!.startsWith('v1:')).toBe(true);
    const again = await reencryptCredentials(prisma as never, crypto, { apply: true });
    expect(again.migrated).toBe(0);
  });

  it('valor que não decifra conta como falha, não é regravado e não vaza no relatório', async () => {
    const tables = seed();
    tables.socialConnection[0].credential = 'v1:aa:bb:cc';
    const report = await reencryptCredentials(fakePrisma(tables) as never, crypto, { apply: true });
    expect(report.failed).toBe(1);
    expect(tables.socialConnection[0].credential).toBe('v1:aa:bb:cc');
    expect(JSON.stringify(report)).not.toContain('aa:bb');
  });
});
