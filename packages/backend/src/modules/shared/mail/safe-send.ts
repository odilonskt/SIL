import { Logger } from '@nestjs/common';

/** Resultado de um envio em lote: quantos e-mails entraram na fila e quantos falharam. */
export interface MailBatchResult {
  total: number;
  enqueued: number;
  failed: number;
}

// Qualquer coisa no formato local@dominio. Larga de propósito: melhor esconder demais que vazar.
const EMAIL_PATTERN = /[^\s<>"'@,;:()[\]]+@[^\s<>"'@,;:()[\]]+/g;
const MAX_LOGGED_ERROR_LENGTH = 200;
// O regex é quadrático em texto longo sem `@`: só a parte que pode sobrar no log precisa ser examinada.
const MAX_MASKED_INPUT_LENGTH = 1000;

/** Troca endereços de e-mail de um texto por `[e-mail]`, para a mensagem poder ir ao log (LGPD). */
export function maskEmails(text: string): string {
  return text.replace(EMAIL_PATTERN, '[e-mail]');
}

function describeError(error: unknown): string {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return maskEmails(raw.slice(0, MAX_MASKED_INPUT_LENGTH)).slice(0, MAX_LOGGED_ERROR_LENGTH);
}

/**
 * Envia o e-mail sem deixar a falha escapar. Serve aos fluxos em que o efeito principal (chamado
 * criado, senha trocada) já foi gravado: se o aviso falhar, o cliente não pode receber 500, porque
 * repetiria a ação e duplicaria o efeito.
 *
 * `MailService` já não lança (enfileira e devolve `false` se falhar); isto protege o chamador de
 * qualquer outra fonte de erro (montagem da mensagem, mudança futura do contrato). O erro vai ao
 * log com o texto mascarado e sem o destinatário: o chamador passa só um `label` ("tipo do e-mail").
 *
 * @returns `true` se o envio foi aceito, `false` se falhou (lançou, ou devolveu `false`).
 */
export async function sendMailBestEffort(
  logger: Logger,
  label: string,
  send: () => Promise<unknown>,
): Promise<boolean> {
  try {
    return (await send()) !== false;
  } catch (error) {
    logger.error(`Falha ao enviar e-mail (${label}): ${describeError(error)}`);
    return false;
  }
}

/**
 * Envia um lote com `Promise.allSettled`: um envio que falha (rejeita ou devolve `false`) não
 * interrompe os demais, e o resultado diz quantos entraram na fila e quantos falharam. Quem
 * chama soma os resultados de cada página e devolve o resumo ao administrador.
 */
export async function runMailBatch<T>(
  items: readonly T[],
  send: (item: T) => Promise<unknown>,
): Promise<MailBatchResult> {
  const settled = await Promise.allSettled(items.map(async (item) => send(item)));
  const failed = settled.filter((r) => r.status === 'rejected' || r.value === false).length;
  return { total: items.length, enqueued: items.length - failed, failed };
}
