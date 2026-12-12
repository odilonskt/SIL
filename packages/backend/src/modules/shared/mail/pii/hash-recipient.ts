import { createHmac } from 'crypto';

/**
 * HMAC-SHA-256 truncado (12 hex chars) de um valor normalizado (trim + minúsculo), com a chave `LOG_PII_HMAC_KEY`.
 * Usado para logar o destinatário de um e-mail sem gravar o endereço em claro, e para derivar o `jobId`
 * determinístico da fila `email-outbound`. Com chave, o espaço de e-mails não é reversível por dicionário (#809).
 *
 * Dois valores iguais (ignorando caixa/espaços) e a mesma chave sempre produzem o mesmo hash; trocar a chave muda
 * todos. A saída nunca contém `@` nem parte literal do valor de entrada.
 */
// Só dev/test usam este valor (o schema exige a chave real fora deles); não protege nada.
let configuredKey: string | undefined;

/** Chamado uma vez no bootstrap (`main.ts`) com o valor validado de `LOG_PII_HMAC_KEY`. */
export function configureLogPiiKey(key: string | undefined): void {
  configuredKey = key;
}

export function hashRecipient(value: string): string {
  if (!configuredKey) {
    throw new Error('LOG_PII_HMAC_KEY não foi configurada');
  }
  return createHmac('sha256', configuredKey)
    .update(value.trim().toLowerCase())
    .digest('hex')
    .slice(0, 12);
}
