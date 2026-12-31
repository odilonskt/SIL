/** Porta do provedor de pagamento. O domínio não sabe quem cobra: cada provedor é um adaptador em `infrastructure`. */

export type PaymentProviderName = 'mercadopago';

/** Token de injeção do array de todos os providers (ver `payments.module.ts`). */
export const PAYMENT_PROVIDERS = Symbol('PAYMENT_PROVIDERS');

export interface CreateCheckoutParams {
  /** `Payment.id` local: a única referência nossa enviada ao provedor, e a chave de idempotência da criação. */
  paymentId: string;
  /** Menor unidade da moeda (centavos). */
  amountInMinor: number;
  currency: 'brl';
  description: string;
  payerEmail?: string;
  successUrl: string;
  failureUrl: string;
  /** Pix e boleto confirmam depois: o comprador volta por aqui enquanto o pagamento está pendente. */
  pendingUrl: string;
  expiresAt: Date;
}

export interface CreateCheckoutResult {
  checkoutUrl: string;
}

export interface PaymentNotification {
  headers: Record<string, string | undefined>;
  query: Record<string, string | undefined>;
}

/**
 * - `CONFIRMED`: pago (valor e moeda a conferir contra o `Payment`).
 * - `FAILED`: recusado ou cancelado; não ativa nem revoga.
 * - `REVERSED`: reembolso total ou contestação (ver `reversalKind`); revoga o que o pagamento comprou.
 * - `RESTORED`: contestação decidida a favor do lojista; devolve o acesso.
 * - `PENDING`: ainda sem efeito (Pix/boleto em aberto, análise).
 */
export type PaymentEventStatus = 'CONFIRMED' | 'FAILED' | 'REVERSED' | 'RESTORED' | 'PENDING';

/** Estado de um pagamento como o PRÓPRIO provedor o informa agora (nunca o corpo da notificação). */
export interface PaymentEvent {
  /** Chave de idempotência do `WebhookEvent`: muda quando o estado muda. */
  eventId: string;
  status: PaymentEventStatus;
  providerPaymentId: string;
  /** `Payment.id` local, quando a referência devolvida pelo provedor o traz. */
  paymentId: string | null;
  amountInMinor: number;
  /** ISO 4217 minúsculo. */
  currency: string | null;
  reversalKind?: 'refunded' | 'charged_back';
  partiallyRefunded?: boolean;
  disputeLost?: boolean;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  createCheckout(params: CreateCheckoutParams): Promise<CreateCheckoutResult>;
  /** Verifica a origem (401 se falhar) e consulta o estado real. `null` = notificação sem interesse. */
  parseNotification(notification: PaymentNotification): Promise<PaymentEvent | null>;
  /** Reconciliação: o pagamento aprovado deste `Payment.id`, se o provedor tiver um. */
  findApprovedPayment(paymentId: string): Promise<PaymentEvent | null>;
}
