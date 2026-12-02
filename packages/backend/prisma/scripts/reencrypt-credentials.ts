import 'dotenv/config';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';
import { CredentialCryptoService } from '../../src/modules/shared/crypto/credential-crypto.service';
import { reencryptCredentials } from '../../src/modules/shared/crypto/reencrypt-credentials';

/**
 * Regrava as credenciais cifradas (2FA, canais, tags de afiliado) no formato `v1:` com a chave atual.
 * Use na rotação da chave: CREDENTIAL_ENCRYPTION_KEY = nova, CREDENTIAL_ENCRYPTION_KEY_PREVIOUS = antiga.
 * Por padrão só simula; `--apply` grava. Imprime só contagens, nunca valores nem chaves.
 *
 * Uso: yarn --cwd packages/backend reencrypt:credentials [--apply]
 */
async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const config = new ConfigService(process.env);
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    const report = await reencryptCredentials(prisma, new CredentialCryptoService(config), {
      apply,
    });
    console.log(
      `${apply ? 'APLICADO' : 'SIMULAÇÃO (nada gravado; use --apply)'}: ` +
        `${report.scanned} lidas, ${report.migrated} ${apply ? 'regravadas' : 'a regravar'}, ${report.failed} falhas`,
    );
    if (report.failed) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  // Só o tipo do erro: a mensagem de uma falha de banco pode citar a URL de conexão.
  console.error('Falha na reencriptação:', error instanceof Error ? error.name : 'erro desconhecido');
  process.exit(1);
});
