import { createHmac, randomBytes } from 'crypto';

/**
 * HMAC-SHA-256 truncado (12 hex chars) de um valor normalizado (trim + minúsculo), com a chave `LOG_PII_HMAC_KEY`.
 * Usado para logar o destinatário de um e-mail sem gravar o endereço em claro, e para derivar o `jobId`
 * determinístico da fila `email-outbound`. Com chave, o espaço de e-mails não é reversível por dicionário (#809).
 *
 * Dois valores iguais (ignorando caixa/espaços) e a mesma chave sempre produzem o mesmo hash; trocar a chave muda
 * todos. A saída nunca contém `@` nem parte literal do valor de entrada.
 */
// Sem chave configurada (só dev/test: o schema a exige fora deles) usa uma chave aleatória por processo,
// nunca uma constante no código.
let configuredKey: string | undefined;
const processKey = randomBytes(32).toString('hex');

/** Chamado uma vez no bootstrap (`main.ts`) com o valor validado de `LOG_PII_HMAC_KEY`. */
export function configureLogPiiKey(key: string | undefined): void {
  // ConfigService cai no process.env cru quando o validado é undefined: em branco vale como ausente.
  configuredKey = key?.trim() ? key : undefined;
}

export function hashRecipient(value: string): string {
  return createHmac('sha256', configuredKey ?? processKey)
    .update(value.trim().toLowerCase())
    .digest('hex')
    .slice(0, 12);
}
