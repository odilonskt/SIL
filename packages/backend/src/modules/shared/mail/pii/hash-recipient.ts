import { createHash } from 'crypto';

/**
 * SHA-256 truncado (12 hex chars) de um valor normalizado (trim + minúsculo). Usado para logar
 * o destinatário de um e-mail sem nunca gravar o endereço em claro, e para derivar o `jobId`
 * determinístico da fila `email-outbound` a partir de conteúdo que não é dado pessoal.
 *
 * Não é reversível (apenas um identificador curto e estável): dois valores iguais (ignorando
 * caixa/espaços) sempre produzem o mesmo hash; valores diferentes produzem hashes diferentes
 * com probabilidade de colisão desprezível. A saída nunca contém `@` nem parte literal do
 * valor de entrada.
 */
export function hashRecipient(value: string): string {
  return createHash('sha256').update(value.trim().toLowerCase()).digest('hex').slice(0, 12);
}
