import type { PrismaClient } from '../../../../generated/prisma/client';
import { CredentialCryptoService } from './credential-crypto.service';

// Colunas que guardam texto cifrado por CredentialCryptoService.
const TARGETS = [
  { model: 'user', column: 'twoFactorSecret' },
  { model: 'socialConnection', column: 'credential' },
  { model: 'marketplaceTag', column: 'affiliateTag' },
] as const;
const BATCH = 200;

export interface ReencryptReport {
  scanned: number;
  migrated: number;
  failed: number;
}

/**
 * Regrava no formato `v1:` (chave atual) tudo o que ainda está no formato antigo ou na chave anterior.
 * Sem `apply` só conta. Nunca devolve nem registra texto decifrado ou chave: só contagens.
 */
export async function reencryptCredentials(
  prisma: PrismaClient,
  crypto: CredentialCryptoService,
  { apply }: { apply: boolean },
): Promise<ReencryptReport> {
  const report: ReencryptReport = { scanned: 0, migrated: 0, failed: 0 };
  for (const { model, column } of TARGETS) {
    // O delegate muda por modelo; a forma de findMany/updateMany é a mesma nos três.
    const delegate = prisma[model] as unknown as {
      findMany(args: unknown): Promise<Array<Record<string, string>>>;
      updateMany(args: unknown): Promise<{ count: number }>;
    };
    let cursor: { id: string } | undefined;
    for (;;) {
      const rows = await delegate.findMany({
        where: { [column]: { not: null } },
        select: { id: true, [column]: true },
        orderBy: { id: 'asc' },
        take: BATCH,
        ...(cursor ? { cursor, skip: 1 } : {}),
      });
      if (!rows.length) break;
      cursor = { id: rows[rows.length - 1].id };
      for (const row of rows) {
        report.scanned++;
        const current = row[column];
        try {
          const plain = crypto.decrypt(current);
          if (!crypto.needsRewrite(current)) continue;
          if (apply) {
            // `where` repete o valor lido: se outra escrita mexeu na linha, não sobrescreve.
            const { count } = await delegate.updateMany({
              where: { id: row.id, [column]: current },
              data: { [column]: crypto.encrypt(plain) },
            });
            if (!count) continue;
          }
          report.migrated++;
        } catch {
          report.failed++;
        }
      }
    }
  }
  return report;
}
