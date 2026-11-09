import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StripeProvider } from './stripe.provider';

const SECRET_KEY = 'sk_test_123';
const WEBHOOK_SECRET = 'whsec_test_123';

function build(env: Record<string, string | number | undefined> = {}) {
  const config: Record<string, string | number | undefined> = {
    STRIPE_SECRET_KEY: SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    ...env,
  };
  const configService = { get: jest.fn((k: string) => config[k]) } as unknown as ConfigService;
  const provider = new StripeProvider(configService);
  return { provider, configService };
}

// Dublê do SDK Stripe: nenhum teste aqui chama rede real.
function fakeSessionsCreate(session: Record<string, unknown>) {
  return jest.fn().mockResolvedValue(session);
}

describe('StripeProvider', () => {
  it('declara name = "stripe"', () => {
    const { provider } = build();
    expect(provider.name).toBe('stripe');
  });

  describe('timeout do cliente do SDK (M5)', () => {
    const clientTimeout = (provider: StripeProvider) =>
      (
        provider as unknown as {
          getClientOrThrow(message: string): { getApiField(key: string): unknown };
        }
      )
        .getClientOrThrow('indisponível')
        .getApiField('timeout');

    it('usa HTTP_FETCH_TIMEOUT_MS quando configurado', () => {
      const { provider } = build({ HTTP_FETCH_TIMEOUT_MS: 8000 });
      expect(clientTimeout(provider)).toBe(8000);
    });

    it('sem a variável, usa 15 s e nunca os 80 s padrão do SDK', () => {
      const { provider } = build();
      expect(clientTimeout(provider)).toBe(15_000);
    });
  });

  describe('createCheckout', () => {
    it('WHEN STRIPE_SECRET_KEY não está configurada THEN recusa com 503 sem chamar o SDK', async () => {
      const { provider } = build({ STRIPE_SECRET_KEY: undefined });

      await expect(
        provider.createCheckout({
          amount: 10000,
          currency: 'usd',
          description: 'Plano Pro',
          externalReference: 'user-1:plan-1',
          successUrl: 'https://app.example.com/success',
          failureUrl: 'https://app.example.com/failure',
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('WHEN amount/currency são informados THEN cria uma Checkout Session com esses valores, nunca uma moeda fixa no provider', async () => {
      const { provider } = build();
      const create = fakeSessionsCreate({
        id: 'cs_test_1',
        url: 'https://checkout.stripe.com/cs_test_1',
      });
      (
        provider as unknown as { stripeClient: { checkout: { sessions: { create: unknown } } } }
      ).stripeClient = { checkout: { sessions: { create } } } as never;

      const result = await provider.createCheckout({
        amount: 12345,
        currency: 'usd',
        description: 'Plano Pro',
        externalReference: 'user-1:plan-1',
        successUrl: 'https://app.example.com/success',
        failureUrl: 'https://app.example.com/failure',
      });

      expect(result).toEqual({ checkoutUrl: 'https://checkout.stripe.com/cs_test_1' });
      const [params] = create.mock.calls[0];
      expect(params.mode).toBe('payment');
      expect(params.client_reference_id).toBe('user-1:plan-1');
      expect(params.success_url).toBe('https://app.example.com/success');
      expect(params.cancel_url).toBe('https://app.example.com/failure');
      expect(params.line_items[0].price_data.currency).toBe('usd');
      expect(params.line_items[0].price_data.unit_amount).toBe(12345);
      expect(params.line_items[0].price_data.product_data.name).toBe('Plano Pro');
    });

    it('chamado duas vezes com o mesmo amount e currency diferente reflete a moeda de cada chamada', async () => {
      const { provider } = build();
      const create = fakeSessionsCreate({ id: 'cs_1', url: 'https://checkout.stripe.com/cs_1' });
      (
        provider as unknown as { stripeClient: { checkout: { sessions: { create: unknown } } } }
      ).stripeClient = { checkout: { sessions: { create } } } as never;

      const base = {
        amount: 1000,
        description: 'Plano',
        externalReference: 'user-1:plan-1',
        successUrl: 'https://app.example.com/success',
        failureUrl: 'https://app.example.com/failure',
      };
      await provider.createCheckout({ ...base, currency: 'usd' });
      await provider.createCheckout({ ...base, currency: 'eur' });

      expect(create.mock.calls[0][0].line_items[0].price_data.currency).toBe('usd');
      expect(create.mock.calls[1][0].line_items[0].price_data.currency).toBe('eur');
    });
  });

  describe('parseWebhookEvent', () => {
    it('WHEN STRIPE_WEBHOOK_SECRET não está configurado THEN recusa com 503', async () => {
      const { provider } = build({ STRIPE_WEBHOOK_SECRET: undefined });

      await expect(
        provider.parseWebhookEvent({
          rawBody: Buffer.from('{}'),
          headers: { 'stripe-signature': 'sig' },
          query: {},
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('WHEN a verificação de assinatura lança THEN recusa com 401, sem interpretar o corpo', async () => {
      const { provider } = build();
      const constructEvent = jest.fn().mockImplementation(() => {
        throw new Error('invalid signature');
      });
      (
        provider as unknown as { stripeClient: { webhooks: { constructEvent: unknown } } }
      ).stripeClient = {
        webhooks: { constructEvent },
      } as never;

      await expect(
        provider.parseWebhookEvent({
          rawBody: Buffer.from('{}'),
          headers: { 'stripe-signature': 'bad-sig' },
          query: {},
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('WHEN checkout.session.completed com payment_status "paid" THEN normaliza para CONFIRMED', async () => {
      const { provider } = build();
      const constructEvent = jest.fn().mockReturnValue({
        id: 'evt_1',
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_test_1',
            payment_status: 'paid',
            amount_total: 12345,
            client_reference_id: 'user-1:plan-1',
          },
        },
      });
      (
        provider as unknown as { stripeClient: { webhooks: { constructEvent: unknown } } }
      ).stripeClient = {
        webhooks: { constructEvent },
      } as never;

      const event = await provider.parseWebhookEvent({
        rawBody: Buffer.from('{}'),
        headers: { 'stripe-signature': 'good-sig' },
        query: {},
      });

      expect(event).toEqual({
        externalEventId: 'evt_1',
        externalReference: 'user-1:plan-1',
        paymentExternalReference: 'cs_test_1',
        amount: 123.45,
        status: 'CONFIRMED',
      });
    });

    it('WHEN o evento não é checkout.session.completed/pago THEN normaliza para IGNORED', async () => {
      const { provider } = build();
      const constructEvent = jest.fn().mockReturnValue({
        id: 'evt_2',
        type: 'checkout.session.expired',
        data: {
          object: {
            id: 'cs_test_2',
            payment_status: 'unpaid',
            amount_total: 12345,
            client_reference_id: 'user-1:plan-1',
          },
        },
      });
      (
        provider as unknown as { stripeClient: { webhooks: { constructEvent: unknown } } }
      ).stripeClient = {
        webhooks: { constructEvent },
      } as never;

      const event = await provider.parseWebhookEvent({
        rawBody: Buffer.from('{}'),
        headers: { 'stripe-signature': 'good-sig' },
        query: {},
      });

      expect(event.status).toBe('IGNORED');
    });

    it('WHEN client_reference_id não segue "<userId>:<planId>" THEN normaliza sem lançar, com externalReference nulo', async () => {
      const { provider } = build();
      const constructEvent = jest.fn().mockReturnValue({
        id: 'evt_3',
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_test_3',
            payment_status: 'paid',
            amount_total: 1000,
            client_reference_id: 'formato-invalido',
          },
        },
      });
      (
        provider as unknown as { stripeClient: { webhooks: { constructEvent: unknown } } }
      ).stripeClient = {
        webhooks: { constructEvent },
      } as never;

      const event = await provider.parseWebhookEvent({
        rawBody: Buffer.from('{}'),
        headers: { 'stripe-signature': 'good-sig' },
        query: {},
      });

      expect(event.status).toBe('CONFIRMED');
      expect(event.externalReference).toBeNull();
      expect(event.paymentExternalReference).toBe('cs_test_3');
    });
  });
});
