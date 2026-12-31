/** Regras de pagamento (BR-PAY), sem Nest, Prisma nem HTTP. */

export const CHECKOUT_TTL_MS = 60 * 60 * 1000;

// Pagamento que ainda pode virar CONFIRMED: PENDING, EXPIRED (Pix/boleto pago depois do prazo vence a expiração) e
// FAILED (nova tentativa de cartão no mesmo checkout depois de uma recusa).
export const CONFIRMABLE_STATUSES: Array<'PENDING' | 'EXPIRED' | 'FAILED'> = [
  'PENDING',
  'EXPIRED',
  'FAILED',
];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `Payment.id` na referência externa. Aceita o formato antigo "<userId>:<planId>:<paymentId>". */
export function paymentIdFromReference(reference: string | null | undefined): string | null {
  const segment = reference?.split(':').pop();
  return segment && UUID_PATTERN.test(segment) ? segment : null;
}

export function toMajor(amountInMinor: number): number {
  return amountInMinor / 100;
}

/**
 * Período que um pagamento aprovado compra (#93, #101). Renovar o MESMO plano com assinatura ainda vigente soma o
 * ciclo ao vencimento atual (o período novo começa onde o anterior termina), então pagar antes do fim não perde
 * dias. Troca de plano e assinatura vencida contam a partir de agora (pró-rata de troca é a #102).
 */
export function renewalPeriod(
  previous: { planId: string; expiresAt: Date | null } | null,
  plan: { id: string; billingCycle: string },
  now: Date,
): { periodStart: Date; expiresAt: Date } {
  const stillValid =
    previous?.planId === plan.id && !!previous.expiresAt && previous.expiresAt > now;
  const periodStart = new Date(stillValid ? previous.expiresAt! : now);
  return { periodStart, expiresAt: periodEnd(periodStart, plan.billingCycle) };
}

export function periodEnd(start: Date, billingCycle: string): Date {
  const end = new Date(start);
  end.setDate(end.getDate() + (billingCycle === 'YEARLY' ? 365 : 30));
  return end;
}

/** Fim do novo período (#93). */
export function renewalExpiry(
  previous: { planId: string; expiresAt: Date | null } | null,
  plan: { id: string; billingCycle: string },
  now: Date,
): Date {
  return renewalPeriod(previous, plan, now).expiresAt;
}
