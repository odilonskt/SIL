/** Nome suportado de provedor de pagamento (ver `payment-provider.registry.ts`). */
export type PaymentProviderName = 'mercadopago' | 'stripe';

export interface CreateCheckoutParams {
  /** Menor unidade monetária que o provider espera (ex.: centavos). */
  amount: number;
  /** ISO 4217, minúsculo; obrigatório — nunca default no código do provider. */
  currency: string;
  description: string;
  /** Convenção "<userId>:<planId>", igual à já usada pelo Mercado Pago. */
  externalReference: string;
  successUrl: string;
  failureUrl: string;
  /**
   * Só usado por providers com um estado "pendente" de checkout distinto de
   * sucesso/falha (Mercado Pago: Pix/boleto). Providers sem esse conceito
   * (ex.: Stripe Checkout Session em modo "payment") ignoram o campo.
   */
  pendingUrl?: string;
}

export interface CreateCheckoutResult {
  checkoutUrl: string;
}

export interface NormalizedPaymentEventRaw {
  rawBody: Buffer;
  headers: Record<string, string>;
  query: Record<string, string>;
}

export interface NormalizedPaymentEvent {
  /** Chave de idempotência do WebhookEvent. */
  externalEventId: string;
  /** "<userId>:<planId>", se reconhecível. */
  externalReference: string | null;
  /** Valor gravado em Payment.externalReference (único). */
  paymentExternalReference: string;
  /** Já na mesma unidade gravada em Payment.amount hoje (valor "de face", não centavos). */
  amount: number;
  /** Só dois estados: webhook não terminal vira IGNORED, sem gravar Payment. */
  status: 'CONFIRMED' | 'IGNORED';
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  createCheckout(params: CreateCheckoutParams): Promise<CreateCheckoutResult>;
  parseWebhookEvent(raw: NormalizedPaymentEventRaw): Promise<NormalizedPaymentEvent>;
}
