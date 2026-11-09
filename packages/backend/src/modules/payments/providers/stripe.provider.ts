import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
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

// Evento de interesse em modo de teste; outros eventos (checkout.session.expired etc.)
// viram IGNORED, igual ao tratamento de status não terminal do Mercado Pago (ver design.md).
const CONFIRMED_EVENT_TYPE = 'checkout.session.completed';
const CONFIRMED_PAYMENT_STATUS = 'paid';

/**
 * Stripe em modo de teste apenas (chaves `sk_test_*`): Checkout Session avulsa
 * (`mode: 'payment'`) + verificação de assinatura de webhook. `amount`/`currency`
 * são sempre parâmetros explícitos (nunca constantes), ao contrário do que o
 * Mercado Pago faz de propósito (ver `MercadoPagoProvider`). Ver
 * `openspec/changes/add-stripe-payment-provider/`.
 */
@Injectable()
export class StripeProvider implements PaymentProvider {
  readonly name = 'stripe' as const;

  // Instanciado sob demanda (lazy) para nunca falhar o boot da aplicação quando
  // STRIPE_SECRET_KEY não está configurada (ver `stripe-checkout` spec: "aplicação
  // sobe normalmente sem Stripe configurado"). Trocável em teste (ver specs).
  private stripeClient: Stripe | undefined;

  constructor(private readonly configService: ConfigService) {}

  async createCheckout(params: CreateCheckoutParams): Promise<CreateCheckoutResult> {
    const stripe = this.getClientOrThrow(
      'STRIPE_SECRET_KEY não configurado — checkout Stripe indisponível',
    );

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      client_reference_id: params.externalReference,
      success_url: params.successUrl,
      cancel_url: params.failureUrl,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: params.currency,
            unit_amount: params.amount,
            product_data: { name: params.description },
          },
        },
      ],
    });

    if (!session.url) {
      throw new ServiceUnavailableException(
        'A Stripe não devolveu uma URL de checkout para esta sessão',
      );
    }

    return { checkoutUrl: session.url };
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

    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(raw.rawBody, signature, webhookSecret);
    } catch {
      throw new UnauthorizedException('Assinatura do webhook da Stripe inválida');
    }

    if (event.type !== CONFIRMED_EVENT_TYPE) {
      return {
        externalEventId: event.id,
        externalReference: null,
        paymentExternalReference: event.id,
        amount: 0,
        status: 'IGNORED',
      };
    }

    const session = event.data.object as Stripe.Checkout.Session;
    const isConfirmed = session.payment_status === CONFIRMED_PAYMENT_STATUS;

    return {
      externalEventId: event.id,
      externalReference: this.parseExternalReference(session.client_reference_id),
      paymentExternalReference: session.id,
      // amount_total vem em centavos (menor unidade); Payment.amount grava o valor "de face".
      amount: (session.amount_total ?? 0) / 100,
      status: isConfirmed ? 'CONFIRMED' : 'IGNORED',
    };
  }

  // Mesma convenção do Mercado Pago: "<userId>:<planId>" (ver design.md).
  private parseExternalReference(reference: string | null | undefined): string | null {
    if (!reference) {
      return null;
    }
    const [userId, planId] = reference.split(':');
    if (!userId || !planId) {
      return null;
    }
    return reference;
  }

  private getClientOrThrow(message: string): Stripe {
    if (this.stripeClient) {
      return this.stripeClient;
    }

    const secretKey = this.configService.get<string>('STRIPE_SECRET_KEY');
    if (!secretKey) {
      throw new ServiceUnavailableException(message);
    }

    // Sem `timeout` o SDK espera 80 s por chamada; usa o mesmo limite das demais chamadas de saída.
    this.stripeClient = new Stripe(secretKey, {
      timeout: this.configService.get<number>('HTTP_FETCH_TIMEOUT_MS') ?? DEFAULT_FETCH_TIMEOUT_MS,
    });
    return this.stripeClient;
  }
}
