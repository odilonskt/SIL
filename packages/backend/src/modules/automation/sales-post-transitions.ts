import { SalesPostStatus } from '../../../generated/prisma/client';

/**
 * Transições permitidas de status de um post de venda (e de seus alvos,
 * que reusam o mesmo enum). O `dispatch` só processa alvos `SCHEDULED`, então
 * hoje nada recupera FAILED → SENT pelo fluxo normal; a transição fica
 * permitida por compatibilidade (reprocesso manual / dados já gravados).
 *
 * ASSISTED (#176): destino/post que aguarda o envio manual confirmado pelo dono. Entra por `SCHEDULED` (disparo) e
 * só sai por `SENT` (confirmação) ou, no agregado do post com algum destino falho, `FAILED`.
 */
const SALES_POST_TRANSITIONS: Record<SalesPostStatus, readonly SalesPostStatus[]> = {
  DRAFT: ['SCHEDULED', 'CANCELED'],
  SCHEDULED: ['ASSISTED', 'SENT', 'FAILED'],
  ASSISTED: ['SENT', 'FAILED'],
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
