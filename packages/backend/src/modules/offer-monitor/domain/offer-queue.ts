/**
 * Fila curta de ofertas de um monitor. Regras puras: o que vence sai, o que passa do teto descarta o mais antigo e a
 * próxima a publicar é a mais antiga ainda válida. Excesso nunca vira rajada: o monitor publica no máximo uma oferta
 * por ciclo (monitor-policy / tick).
 */
export interface QueuedOffer {
  id: string;
  createdAt: Date;
  expiresAt: Date;
}

export interface QueuePlan<T extends QueuedOffer = QueuedOffer> {
  /** Venceram: viram `EXPIRED`. */
  expire: string[];
  /** Passaram do teto: viram `QUEUE_FULL` (a mais antiga primeiro). */
  drop: string[];
  /** O que continua esperando, da mais antiga para a mais nova. */
  keep: T[];
}

export function planQueue<T extends QueuedOffer>(
  queued: readonly T[],
  now: Date,
  queueMax: number,
): QueuePlan<T> {
  const byAge = [...queued].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const expire = byAge.filter((o) => o.expiresAt.getTime() <= now.getTime()).map((o) => o.id);
  const alive = byAge.filter((o) => o.expiresAt.getTime() > now.getTime());
  const overflow = Math.max(0, alive.length - queueMax);
  return {
    expire,
    drop: alive.slice(0, overflow).map((o) => o.id),
    keep: alive.slice(overflow),
  };
}

/** Próxima a publicar: a mais antiga que ainda vale. */
export function pickNext<T extends QueuedOffer>(keep: readonly T[]): T | null {
  return keep[0] ?? null;
}

/** Cabe mais uma sem descartar? Usado na entrada: se não couber, a mais antiga cede lugar. */
export function willOverflow(currentSize: number, queueMax: number): boolean {
  return currentSize >= queueMax;
}
