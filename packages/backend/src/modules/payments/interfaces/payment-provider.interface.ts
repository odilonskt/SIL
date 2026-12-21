/** Nome suportado de provedor de pagamento (ver `payment-provider.registry.ts`). */
export type PaymentProviderName = 'stripe';

export interface CreateCheckoutParams {
  /** Menor unidade monetária da moeda (centavos; JPY = ienes). Nunca "valor de face". */
  amount: number;
  /** ISO 4217, minúsculo; obrigatório — nunca default no código do provider. */
  currency: string;
  description: string;
  /** Convenção "<userId>:<planId>[:<paymentId>]", parseada por `parseExternalReference`. */
  externalReference: string;
  successUrl: string;
  failureUrl: string;
  /**
   * Só usado por providers com um estado "pendente" de checkout distinto de
   * sucesso/falha (Pix/boleto). Providers sem esse conceito
   * (ex.: Stripe Checkout Session em modo "payment") ignoram o campo.
   */
  pendingUrl?: string;
  /**
   * `Payment.id` local. A Stripe o usa em `client_reference_id`, `metadata.payment_id` e na
   * `Idempotency-Key` da criação da sessão. Providers sem esse conceito ignoram o campo.
   */
  paymentId?: string;
  /** Conferência extra no `metadata` (Stripe): o webhook cruza com o `Payment` gravado. */
  userId?: string;
  planId?: string;
  /** Instante em que o checkout vence (Stripe `expires_at`). Ignorado por quem não expira. */
  expiresAt?: Date;
  /**
   * `lookup_key` do Price do plano no catálogo da Stripe (ver `utils/stripe-catalog.ts`). Só uma dica: o valor
   * cobrado é sempre `amount`. Providers sem catálogo ignoram o campo.
   */
  priceLookupKey?: string;
}

export interface CreateCheckoutResult {
  checkoutUrl: string;
  /** Id da sessão no provedor (Stripe: `cs_...`); guardado no `Payment` para a reconciliação. Nunca vai ao cliente. */
  sessionId?: string;
}

export interface NormalizedPaymentEventRaw {
  rawBody: Buffer;
  headers: Record<string, string>;
  query: Record<string, string>;
}

/**
 * - `CONFIRMED`: pagamento aprovado (valor/moeda a validar contra o `Payment`).
 * - `FAILED`: tentativa falhou; não ativa nem revoga.
 * - `EXPIRED`: checkout venceu sem pagamento.
 * - `REVERSED`: reembolso total ou disputa aberta (ver `reversalKind`); revoga o plano.
 * - `RESTORED`: disputa encerrada a favor do lojista; devolve o acesso revogado na abertura.
 * - `IGNORED`: sem efeito (tipo não tratado, pagamento assíncrono ainda pendente, reembolso parcial).
 */
export type NormalizedPaymentEventStatus =
  'CONFIRMED' | 'FAILED' | 'EXPIRED' | 'REVERSED' | 'RESTORED' | 'IGNORED';

export interface NormalizedPaymentEvent {
  /** Chave de idempotência do WebhookEvent. */
  externalEventId: string;
  /** Tipo do evento no provedor (só para log/auditoria; nunca payload). */
  eventType: string;
  status: NormalizedPaymentEventStatus;
  /** `Payment.id` local (metadata.payment_id / client_reference_id), se o evento o traz. */
  paymentId: string | null;
  /** "<userId>:<planId>[:<paymentId>]" (formato composto de sessões antigas), se reconhecível. */
  externalReference: string | null;
  /** Valor gravado em Payment.externalReference (único) na confirmação (id da Session). */
  paymentExternalReference: string;
  /** payment_intent do provedor: único elo entre `charge.*` e o `Payment` local. */
  providerPaymentIntentId: string | null;
  /** ISO 4217 minúsculo; null quando o evento não traz valor (expiração, falha). */
  currency: string | null;
  /** Valor exato na menor unidade da moeda (JPY sem dividir, BHD com 3 casas). 0 sem valor. */
  amountInMinor: number;
  /** Só em `REVERSED`. */
  reversalKind?: 'refunded' | 'charged_back';
  /** Motivo curto de um `IGNORED` que merece auditoria (ex.: `partial_refund`). */
  ignoredReason?: string;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  createCheckout(params: CreateCheckoutParams): Promise<CreateCheckoutResult>;
  parseWebhookEvent(raw: NormalizedPaymentEventRaw): Promise<NormalizedPaymentEvent>;
  /**
   * Consulta a sessão no provedor (reconciliação). Devolve um evento `CONFIRMED` se ela está paga e `null` se não.
   * Erro do provedor propaga.
   */
  retrieveCheckoutEvent?(sessionId: string): Promise<NormalizedPaymentEvent | null>;
}
