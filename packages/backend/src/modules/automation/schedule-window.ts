import { BadRequestException } from '@nestjs/common';

/** Agendar exige pelo menos 1 minuto de folga e no máximo 30 dias à frente (composer e chat usam a mesma regra). */
export const MIN_SCHEDULE_LEAD_MS = 60_000;
export const MAX_SCHEDULE_AHEAD_MS = 30 * 24 * 60 * 60 * 1000;

export const SCHEDULE_WINDOW_MESSAGE =
  'scheduledAt deve estar entre 1 minuto e 30 dias a partir de agora';

/**
 * Valida que `raw` (ISO ou Date) cai entre agora + 1 min e agora + 30 dias e devolve a data. Lança 400 caso contrário
 * (inclui data inválida).
 */
export function assertScheduleWithinBounds(raw: string | Date, now: number = Date.now()): Date {
  const at = raw instanceof Date ? raw : new Date(raw);
  const ahead = at.getTime() - now;
  if (Number.isNaN(ahead) || ahead < MIN_SCHEDULE_LEAD_MS || ahead > MAX_SCHEDULE_AHEAD_MS) {
    throw new BadRequestException(SCHEDULE_WINDOW_MESSAGE);
  }
  return at;
}
