import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';

/**
 * Registra a falha de um job do BullMQ (#74). Sem isto uma falha definitiva só existia no Redis (`removeOnFail` guarda
 * 50). Entram só o id do job (correlação), o que ele processava, a tentativa e o NOME do erro: a mensagem pode
 * carregar token, URL de webhook ou corpo de resposta de um canal, então nunca vai para o log.
 *
 * O evento `failed` dispara a cada tentativa que lança; `final` diz se ainda haverá retry (warn) ou não (error).
 */
export function logFailedJob(
  logger: Logger,
  job: Job | undefined,
  error: Error,
  subject: string,
): void {
  const attempts = job?.opts.attempts ?? 1;
  const made = job?.attemptsMade ?? 0;
  // `finishedOn` só é preenchido pelo BullMQ na falha definitiva: cobre o que a conta de tentativas não vê
  // (UnrecoverableError, maxStartedAttempts, backoff que desiste, job travado). Sem o job (removido ou perdido) não
  // há como saber se haverá retry: trata como definitiva para não passar em silêncio.
  const final = job === undefined || typeof job.finishedOn === 'number' || made >= attempts;
  const line = `[${job?.id ?? 'sem-job'}] ${subject} falhou na tentativa ${made}/${attempts} (${
    final ? 'definitiva' : 'vai retentar'
  }): ${error.name}`;

  if (final) {
    logger.error(line);
  } else {
    logger.warn(line);
  }
}
