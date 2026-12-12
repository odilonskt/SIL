import { createHmac, randomBytes } from 'crypto';

// Chave do HMAC (`LOG_PII_HMAC_KEY`, validada no Zod; obrigatória em produção). Sem ela (dev/teste),
// vale uma chave aleatória do processo: nunca um valor conhecido, só que o hash muda a cada boot.
let hmacKey: string | Buffer = randomBytes(32);

/** Chamada uma vez no boot pelo `MailModule` com o valor já validado do ambiente. */
export function setRecipientHashKey(key: string | undefined): void {
  if (key) hmacKey = key;
}

/**
 * HMAC-SHA-256 truncado (12 hex chars) de um valor normalizado (trim + minúsculo). Usado para
 * logar o destinatário de um e-mail sem nunca gravar o endereço em claro, e para derivar o `jobId`
 * determinístico da fila `email-outbound` a partir de conteúdo que não é dado pessoal.
 *
 * Com chave, o hash não se reverte por dicionário de e-mails sem o segredo (alerta #13 do code
 * scanning: SHA-256 sem chave). Dois valores iguais (ignorando caixa/espaços) sempre produzem o
 * mesmo hash; a saída nunca contém `@` nem parte literal da entrada. Girar a chave muda todos os
 * hashes: nada os persiste além de `jobId` e log (não há lista de supressão), então não há migração,
 * só a deduplicação de jobs em voo na troca.
 */
export function hashRecipient(value: string): string {
  return createHmac('sha256', hmacKey)
    .update(value.trim().toLowerCase())
    .digest('hex')
    .slice(0, 12);
}
