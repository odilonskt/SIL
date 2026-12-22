import {
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { DEFAULT_FETCH_TIMEOUT_MS } from '../../shared/http/fetch-with-timeout';
import {
  CreateCheckoutParams,
  CreateCheckoutResult,
  NormalizedPaymentEvent,
  NormalizedPaymentEventRaw,
  PaymentProvider,
} from '../interfaces/payment-provider.interface';

const DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type StripeMetadata = Record<string, string> | null | undefined;

/**
 * Stripe: Checkout Session avulsa (`mode: 'payment'`) + verificação de assinatura de webhook e normalização
 * dos eventos para `NormalizedPaymentEvent`. Chaves `sk_test_*` e `sk_live_*` têm o mesmo comportamento (o
 * boot só loga o modo, nunca a chave). `amount`/`currency` são sempre parâmetros explícitos, na menor unidade
 * da moeda (JPY sem casas, BHD com 3): nada aqui divide por 100. Ver
 * `openspec/changes/stripe-pagamento-global/`.
 */
@Injectable()
export class StripeProvider implements PaymentProvider, OnModuleInit {
  readonly name = 'stripe' as const;
  private readonly logger = new Logger(StripeProvider.name);

  // Instanciado sob demanda (lazy) para nunca falhar o boot da aplicação quando
  // STRIPE_SECRET_KEY não está configurada. Trocável em teste (ver specs).
  private stripeClient: Stripe | undefined;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    const secretKey = this.configService.get<string>('STRIPE_SECRET_KEY');
    if (secretKey) {
      this.logger.log(
        `Stripe configurada em modo ${secretKey.startsWith('sk_live_') ? 'live' : 'test'}`,
      );
    }
  }

  async createCheckout(params: CreateCheckoutParams): Promise<CreateCheckoutResult> {
    const stripe = this.getClientOrThrow(
      'STRIPE_SECRET_KEY não configurado — checkout Stripe indisponível',
    );

    // `Payment.id` é o id do pagamento do checkout ao recibo: client_reference_id, metadata e a chave de
    // idempotência. Sem ele (chamada fora do fluxo do service) cai na referência composta antiga.
    const metadata: Record<string, string> = {};
    if (params.paymentId) metadata.payment_id = params.paymentId;
    if (params.userId) metadata.user_id = params.userId;
    if (params.planId) metadata.plan_id = params.planId;
    const hasMetadata = Object.keys(metadata).length > 0;

    const taxEnabled = this.configService.get<boolean>('STRIPE_TAX_ENABLED') === true;
    const { lineItem, usesCatalogPrice } = await this.resolveLineItem(stripe, params);

    const session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        // Checkout Studio (fixed_by_ui). SDK stripe 18.x (< 21): `hosted`; a partir da 21 vira `hosted_page`.
        ui_mode: 'hosted',
        billing_address_collection: 'auto',
        phone_number_collection: { enabled: false },
        allow_promotion_codes: false,
        submit_type: 'auto',
        origin_context: 'mobile_app',
        // Sem conversão cambial (BR-PAY-010): o cliente paga na moeda e no valor que o servidor calculou. O
        // adaptive pricing da Stripe vem ligado por padrão e converteria para a moeda local do cliente.
        adaptive_pricing: { enabled: false },
        client_reference_id: params.paymentId ?? params.externalReference,
        ...(hasMetadata && { metadata, payment_intent_data: { metadata } }),
        ...(params.expiresAt && { expires_at: Math.floor(params.expiresAt.getTime() / 1000) }),
        ...(taxEnabled && { automatic_tax: { enabled: true } }),
        // Price multi-moeda do catálogo: sem `currency` a Stripe escolheria a moeda pelo país do cliente.
        ...(usesCatalogPrice && { currency: params.currency }),
        success_url: params.successUrl,
        cancel_url: params.failureUrl,
        line_items: [lineItem],
      },
      // Reenvio por timeout devolve a mesma sessão em vez de criar outra.
      params.paymentId ? { idempotencyKey: `payment:${params.paymentId}` } : undefined,
    );

    if (!session.url) {
      throw new ServiceUnavailableException(
        'A Stripe não devolveu uma URL de checkout para esta sessão',
      );
    }

    return { checkoutUrl: session.url, sessionId: session.id };
  }

  /**
   * O valor cobrado é SEMPRE `params.amount` (calculado no servidor, já com o desconto de indicação). O catálogo
   * da Stripe só evita um Product novo por checkout:
   * - Price do catálogo com o mesmo valor nessa moeda: usa o Price.
   * - Valor diferente (desconto, ou preço do catálogo defasado): cobra `params.amount` ligado ao mesmo Product.
   * - Sem catálogo (conta sem os planos, Price recorrente, falha na consulta): comportamento antigo, Product
   *   avulso com o nome do plano.
   */
  private async resolveLineItem(
    stripe: Stripe,
    params: CreateCheckoutParams,
  ): Promise<{
    lineItem: Stripe.Checkout.SessionCreateParams.LineItem;
    usesCatalogPrice: boolean;
  }> {
    const standalone = {
      lineItem: {
        quantity: 1,
        price_data: {
          currency: params.currency,
          unit_amount: params.amount,
          product_data: { name: params.description },
        },
      },
      usesCatalogPrice: false,
    };
    const lookupKey = params.priceLookupKey;
    if (!lookupKey) return standalone;

    let catalogPrice: Stripe.Price | undefined;
    try {
      const found = await stripe.prices.list({
        lookup_keys: [lookupKey],
        active: true,
        limit: 1,
        expand: ['data.currency_options'],
      });
      catalogPrice = found.data[0];
    } catch {
      // Sem mensagem do erro da Stripe: só a chave do catálogo, que não é dado pessoal.
      this.logger.warn(`Catálogo da Stripe indisponível (${lookupKey}); usando preço avulso`);
      return standalone;
    }
    // Price recorrente não pode entrar em `mode: 'payment'`.
    if (!catalogPrice || catalogPrice.type !== 'one_time') return standalone;

    const catalogAmount =
      catalogPrice.currency_options?.[params.currency]?.unit_amount ??
      (catalogPrice.currency === params.currency ? catalogPrice.unit_amount : null);
    if (catalogAmount === params.amount) {
      return { lineItem: { quantity: 1, price: catalogPrice.id }, usesCatalogPrice: true };
    }

    this.logger.log(
      `Valor do checkout difere do catálogo (${lookupKey}, ${params.currency}); cobrando o valor do servidor`,
    );
    const productId =
      typeof catalogPrice.product === 'string' ? catalogPrice.product : catalogPrice.product.id;
    return {
      lineItem: {
        quantity: 1,
        price_data: {
          currency: params.currency,
          unit_amount: params.amount,
          product: productId,
        },
      },
      usesCatalogPrice: false,
    };
  }

  async parseWebhookEvent(raw: NormalizedPaymentEventRaw): Promise<NormalizedPaymentEvent> {
    const webhookSecret = this.configService.get<string>('STRIPE_WEBHOOK_SECRET');
    if (!webhookSecret) {
      throw new ServiceUnavailableException(
        'Webhook da Stripe não configurado (falta STRIPE_WEBHOOK_SECRET)',
      );
    }

    const stripe = this.getClientOrThrow(
      'STRIPE_SECRET_KEY não configurado — não é possível verificar o webhook da Stripe',
    );

    const signature = raw.headers['stripe-signature'];
    const tolerance =
      this.configService.get<number>('STRIPE_WEBHOOK_TOLERANCE_SECONDS') ??
      DEFAULT_WEBHOOK_TOLERANCE_SECONDS;

    let event: Stripe.Event;
    try {
      // Assinatura (comparação em tempo constante, no SDK) e tolerância de timestamp. O motivo da falha não
      // volta ao chamador: nada de payload no erro.
      event = stripe.webhooks.constructEvent(raw.rawBody, signature, webhookSecret, tolerance);
    } catch {
      throw new UnauthorizedException('Assinatura do webhook da Stripe inválida');
    }

    return this.normalize(event);
  }

  /**
   * Reconciliação: lê a Checkout Session na Stripe (só leitura) e, se paga, a normaliza como um
   * `checkout.session.completed` sintético (`externalEventId` = `reconcile:<session>`, idempotente).
   */
  async retrieveCheckoutEvent(sessionId: string): Promise<NormalizedPaymentEvent | null> {
    const stripe = this.getClientOrThrow(
      'STRIPE_SECRET_KEY não configurado — não é possível reconciliar com a Stripe',
    );
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== 'paid') {
      return null;
    }
    return this.fromSession(
      {
        id: `reconcile:${session.id}`,
        type: 'checkout.session.completed',
        data: { object: session },
      } as unknown as Stripe.Event,
      'completed',
    );
  }

  private normalize(event: Stripe.Event): NormalizedPaymentEvent {
    switch (event.type) {
      case 'checkout.session.completed':
        return this.fromSession(event, 'completed');
      case 'checkout.session.async_payment_succeeded':
        return this.fromSession(event, 'succeeded');
      case 'checkout.session.async_payment_failed':
        return this.fromSession(event, 'failed');
      case 'checkout.session.expired':
        return this.fromSession(event, 'expired');
      case 'payment_intent.payment_failed':
        return this.fromPaymentIntentFailed(event);
      case 'charge.refunded':
        return this.fromChargeRefunded(event);
      case 'charge.dispute.created':
        return this.fromDispute(event, 'created');
      case 'charge.dispute.closed':
        return this.fromDispute(event, 'closed');
      default:
        return this.base(event, { status: 'IGNORED' });
    }
  }

  private base(
    event: Stripe.Event,
    overrides: Partial<NormalizedPaymentEvent> = {},
  ): NormalizedPaymentEvent {
    return {
      externalEventId: event.id,
      eventType: event.type,
      status: 'IGNORED',
      paymentId: null,
      externalReference: null,
      paymentExternalReference: event.id,
      providerPaymentIntentId: null,
      currency: null,
      amountInMinor: 0,
      ...overrides,
    };
  }

  private fromSession(
    event: Stripe.Event,
    kind: 'completed' | 'succeeded' | 'failed' | 'expired',
  ): NormalizedPaymentEvent {
    const session = event.data.object as Stripe.Checkout.Session;
    const reference = this.parseSessionReference(session);
    const common = {
      ...reference,
      paymentExternalReference: session.id,
      providerPaymentIntentId: this.idOf(session.payment_intent),
      currency: session.currency ? session.currency.toLowerCase() : null,
      // `amount_total` já vem na menor unidade da moeda: nunca dividir por 100.
      amountInMinor: session.amount_total ?? 0,
    };

    if (kind === 'failed') return this.base(event, { ...common, status: 'FAILED' });
    if (kind === 'expired') return this.base(event, { ...common, status: 'EXPIRED' });

    if (session.payment_status === 'paid') {
      return this.base(event, { ...common, status: 'CONFIRMED' });
    }
    // Boleto/débito: o `completed` chega "unpaid" e só `async_payment_succeeded` confirma.
    return this.base(event, {
      ...common,
      status: 'IGNORED',
      ignoredReason: kind === 'completed' ? 'async_payment_pending' : 'session_not_paid',
    });
  }

  private fromPaymentIntentFailed(event: Stripe.Event): NormalizedPaymentEvent {
    const intent = event.data.object as Stripe.PaymentIntent;
    return this.base(event, {
      status: 'FAILED',
      paymentId: this.paymentIdOf(intent.metadata),
      providerPaymentIntentId: intent.id,
      currency: intent.currency ? intent.currency.toLowerCase() : null,
      amountInMinor: intent.amount ?? 0,
    });
  }

  private fromChargeRefunded(event: Stripe.Event): NormalizedPaymentEvent {
    const charge = event.data.object as Stripe.Charge;
    const common = {
      paymentId: this.paymentIdOf(charge.metadata),
      providerPaymentIntentId: this.idOf(charge.payment_intent),
      currency: charge.currency ? charge.currency.toLowerCase() : null,
      amountInMinor: charge.amount ?? 0,
    };
    const fullyRefunded = charge.refunded === true || charge.amount_refunded >= charge.amount;
    if (!fullyRefunded) {
      return this.base(event, { ...common, status: 'IGNORED', ignoredReason: 'partial_refund' });
    }
    return this.base(event, { ...common, status: 'REVERSED', reversalKind: 'refunded' });
  }

  private fromDispute(event: Stripe.Event, kind: 'created' | 'closed'): NormalizedPaymentEvent {
    const dispute = event.data.object as Stripe.Dispute;
    const common = {
      paymentId: this.paymentIdOf(dispute.metadata),
      providerPaymentIntentId: this.idOf(dispute.payment_intent),
      currency: dispute.currency ? dispute.currency.toLowerCase() : null,
      amountInMinor: dispute.amount ?? 0,
    };
    if (kind === 'created') {
      // Decisão do produto: revoga já na abertura (restaura se a disputa for ganha).
      return this.base(event, { ...common, status: 'REVERSED', reversalKind: 'charged_back' });
    }
    if (dispute.status === 'won') {
      return this.base(event, { ...common, status: 'RESTORED' });
    }
    return this.base(event, {
      ...common,
      status: 'IGNORED',
      ignoredReason: `dispute_closed_${dispute.status}`,
    });
  }

  /**
   * `Payment.id` puro em `metadata.payment_id` / `client_reference_id`; o formato composto
   * "<userId>:<planId>[:<paymentId>]" continua aceito para sessões criadas antes desta change.
   */
  private parseSessionReference(session: Stripe.Checkout.Session): {
    paymentId: string | null;
    externalReference: string | null;
  } {
    const fromMetadata = this.paymentIdOf(session.metadata);
    const clientReference = session.client_reference_id ?? null;

    if (clientReference && UUID_PATTERN.test(clientReference)) {
      return { paymentId: fromMetadata ?? clientReference, externalReference: null };
    }
    if (clientReference) {
      const [userId, planId] = clientReference.split(':');
      if (userId && planId) {
        return { paymentId: fromMetadata, externalReference: clientReference };
      }
    }
    return { paymentId: fromMetadata, externalReference: null };
  }

  private paymentIdOf(metadata: StripeMetadata): string | null {
    const value = metadata?.payment_id;
    return value && UUID_PATTERN.test(value) ? value : null;
  }

  private idOf(value: string | { id: string } | null | undefined): string | null {
    if (!value) return null;
    return typeof value === 'string' ? value : value.id;
  }

  private getClientOrThrow(message: string): Stripe {
    if (this.stripeClient) {
      return this.stripeClient;
    }

    const secretKey = this.configService.get<string>('STRIPE_SECRET_KEY');
    if (!secretKey) {
      // O detalhe (nome da variável) fica no log; quem paga recebe só uma mensagem neutra.
      this.logger.error(message);
      throw new ServiceUnavailableException(
        'Pagamento indisponível no momento. Tente novamente mais tarde.',
      );
    }

    // Sem `timeout` o SDK espera 80 s por chamada; usa o mesmo limite das demais chamadas de saída.
    this.stripeClient = new Stripe(secretKey, {
      timeout: this.configService.get<number>('HTTP_FETCH_TIMEOUT_MS') ?? DEFAULT_FETCH_TIMEOUT_MS,
    });
    return this.stripeClient;
  }
}
