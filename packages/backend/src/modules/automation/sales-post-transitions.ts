import { SalesPostStatus } from '../../../generated/prisma/client';

/**
 * Transições permitidas de status de um post de venda (e de seus alvos,
 * que reusam o mesmo enum). FAILED não é terminal: o disparo é idempotente
 * e o BullMQ reexecuta o job em caso de erro (ver
 * SalesPostDispatchQueueService), então um retry que corrige o problema
 * precisa poder mover FAILED → SENT.
 */
const SALES_POST_TRANSITIONS: Record<SalesPostStatus, readonly SalesPostStatus[]> = {
  DRAFT: ['SCHEDULED', 'CANCELED'],
  SCHEDULED: ['SENT', 'FAILED'],
  FAILED: ['SENT', 'FAILED'],
  SENT: [],
  CANCELED: [],
};

export class InvalidSalesPostTransitionError extends Error {
  constructor(
    readonly from: SalesPostStatus,
    readonly to: SalesPostStatus,
  ) {
    super(`Transição de status de post de venda não permitida: ${from} → ${to}`);
    this.name = 'InvalidSalesPostTransitionError';
  }
}

/**
 * Lança `InvalidSalesPostTransitionError` se `from -> to` não for uma
 * transição permitida. `from === to` é sempre permitido (no-op idempotente).
 */
export function assertValidSalesPostTransition(from: SalesPostStatus, to: SalesPostStatus): void {
  if (from === to) {
    return;
  }

  if (!SALES_POST_TRANSITIONS[from].includes(to)) {
    throw new InvalidSalesPostTransitionError(from, to);
  }
}
