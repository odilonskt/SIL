import { Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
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
    const PAYMENT_ID = '11111111-1111-4111-8111-111111111111';
    const params = {
      amount: 12345,
      currency: 'usd',
      description: 'Plano Pro',
      externalReference: `user-1:plan-1:${PAYMENT_ID}`,
      successUrl: 'https://app.example.com/success',
      failureUrl: 'https://app.example.com/failure',
    };
    const full = {
      ...params,
      paymentId: PAYMENT_ID,
      userId: 'user-1',
      planId: 'plan-1',
      expiresAt: new Date('2026-11-10T12:31:00Z'),
    };

    function withCreate(provider: StripeProvider) {
      const create = fakeSessionsCreate({
        id: 'cs_test_1',
        url: 'https://checkout.stripe.com/cs_test_1',
      });
      (
        provider as unknown as { stripeClient: { checkout: { sessions: { create: unknown } } } }
      ).stripeClient = { checkout: { sessions: { create } } } as never;
      return create;
    }

    it('WHEN STRIPE_SECRET_KEY não está configurada THEN recusa com 503 sem chamar o SDK', async () => {
      const { provider } = build({ STRIPE_SECRET_KEY: undefined });

      await expect(provider.createCheckout(params)).rejects.toThrow(ServiceUnavailableException);
      // A mensagem que chega ao usuário não revela o nome da variável de ambiente.
      await expect(provider.createCheckout(params)).rejects.toThrow(/^Pagamento indisponível/);
    });

    it('envia o Payment.id em client_reference_id, metadata e payment_intent_data, com Idempotency-Key derivada', async () => {
      const { provider } = build();
      const create = withCreate(provider);

      const result = await provider.createCheckout(full);

      expect(result).toEqual({
        checkoutUrl: 'https://checkout.stripe.com/cs_test_1',
        sessionId: 'cs_test_1',
      });
      const [body, options] = create.mock.calls[0];
      expect(body.client_reference_id).toBe(PAYMENT_ID);
      const metadata = { payment_id: PAYMENT_ID, user_id: 'user-1', plan_id: 'plan-1' };
      expect(body.metadata).toEqual(metadata);
      expect(body.payment_intent_data).toEqual({ metadata });
      expect(options).toEqual({ idempotencyKey: `payment:${PAYMENT_ID}` });
    });

    it('a mesma chamada repetida usa a mesma Idempotency-Key (a Stripe devolve a mesma sessão)', async () => {
      const { provider } = build();
      const create = withCreate(provider);

      await provider.createCheckout(full);
      await provider.createCheckout(full);

      expect(create.mock.calls[0][1]).toEqual(create.mock.calls[1][1]);
    });

    it('expires_at vai em segundos (epoch) a partir de expiresAt', async () => {
      const { provider } = build();
      const create = withCreate(provider);

      await provider.createCheckout(full);

      expect(create.mock.calls[0][0].expires_at).toBe(
        Math.floor(new Date('2026-11-10T12:31:00Z').getTime() / 1000),
      );
    });

    it('amount/currency são os informados (JPY sem divisão por 100), nunca uma moeda fixa', async () => {
      const { provider } = build();
      const create = withCreate(provider);

      await provider.createCheckout({ ...full, amount: 3000, currency: 'jpy' });
      await provider.createCheckout({ ...full, amount: 1890, currency: 'eur' });

      const [first] = create.mock.calls[0];
      const [second] = create.mock.calls[1];
      expect(first.line_items[0].price_data).toMatchObject({ currency: 'jpy', unit_amount: 3000 });
      expect(second.line_items[0].price_data).toMatchObject({ currency: 'eur', unit_amount: 1890 });
      expect(first.mode).toBe('payment');
      expect(first.success_url).toBe(params.successUrl);
      expect(first.cancel_url).toBe(params.failureUrl);
    });

    describe('catálogo de planos (lookup_key)', () => {
      const LOOKUP_KEY = 'sil_pro_monthly';
      const catalogPrice = {
        id: 'price_pro_monthly',
        type: 'one_time',
        currency: 'brl',
        unit_amount: 4990,
        product: 'sil_pro',
        currency_options: { brl: { unit_amount: 4990 }, usd: { unit_amount: 999 } },
      };

      function withCatalog(provider: StripeProvider, list: jest.Mock) {
        const create = fakeSessionsCreate({
          id: 'cs_test_1',
          url: 'https://checkout.stripe.com/cs_test_1',
        });
        (provider as unknown as { stripeClient: unknown }).stripeClient = {
          checkout: { sessions: { create } },
          prices: { list },
        };
        return create;
      }

      it('valor do servidor igual ao do catálogo: usa o Price e fixa a moeda da sessão', async () => {
        const { provider } = build();
        const list = jest.fn().mockResolvedValue({ data: [catalogPrice] });
        const create = withCatalog(provider, list);

        await provider.createCheckout({
          ...full,
          amount: 999,
          currency: 'usd',
          priceLookupKey: LOOKUP_KEY,
        });

        expect(list).toHaveBeenCalledWith(
          expect.objectContaining({ lookup_keys: [LOOKUP_KEY], active: true }),
        );
        const [body] = create.mock.calls[0];
        expect(body.line_items).toEqual([{ quantity: 1, price: 'price_pro_monthly' }]);
        expect(body.currency).toBe('usd');
      });

      it('valor com desconto: cobra o valor do servidor ligado ao mesmo Product, nunca o do catálogo', async () => {
        const { provider } = build();
        const create = withCatalog(provider, jest.fn().mockResolvedValue({ data: [catalogPrice] }));

        await provider.createCheckout({
          ...full,
          amount: 899,
          currency: 'usd',
          priceLookupKey: LOOKUP_KEY,
        });

        const [body] = create.mock.calls[0];
        expect(body.line_items).toEqual([
          { quantity: 1, price_data: { currency: 'usd', unit_amount: 899, product: 'sil_pro' } },
        ]);
        expect(body.currency).toBeUndefined();
      });

      it('Price do catálogo defasado (valor diferente do servidor): vale o servidor', async () => {
        const { provider } = build();
        const create = withCatalog(provider, jest.fn().mockResolvedValue({ data: [catalogPrice] }));

        await provider.createCheckout({
          ...full,
          amount: 5990,
          currency: 'brl',
          priceLookupKey: LOOKUP_KEY,
        });

        expect(create.mock.calls[0][0].line_items[0].price_data).toMatchObject({
          currency: 'brl',
          unit_amount: 5990,
        });
      });

      it('moeda que o Price não tem: cobra o valor do servidor ligado ao Product', async () => {
        const { provider } = build();
        const create = withCatalog(provider, jest.fn().mockResolvedValue({ data: [catalogPrice] }));

        await provider.createCheckout({
          ...full,
          amount: 899,
          currency: 'eur',
          priceLookupKey: LOOKUP_KEY,
        });

        expect(create.mock.calls[0][0].line_items[0].price_data).toMatchObject({
          currency: 'eur',
          unit_amount: 899,
          product: 'sil_pro',
        });
      });

      it('conta sem o catálogo: comportamento antigo (Product avulso com o nome do plano)', async () => {
        const { provider } = build();
        const create = withCatalog(provider, jest.fn().mockResolvedValue({ data: [] }));

        await provider.createCheckout({ ...full, priceLookupKey: LOOKUP_KEY });

        expect(create.mock.calls[0][0].line_items[0].price_data).toMatchObject({
          unit_amount: 12345,
          product_data: { name: 'Plano Pro' },
        });
      });

      it('Price recorrente no catálogo não entra em mode payment', async () => {
        const { provider } = build();
        const recurring = { ...catalogPrice, type: 'recurring' };
        const create = withCatalog(provider, jest.fn().mockResolvedValue({ data: [recurring] }));

        await provider.createCheckout({
          ...full,
          amount: 999,
          currency: 'usd',
          priceLookupKey: LOOKUP_KEY,
        });

        const [body] = create.mock.calls[0];
        expect(body.line_items[0].price).toBeUndefined();
        expect(body.line_items[0].price_data.product_data).toEqual({ name: 'Plano Pro' });
      });

      it('falha ao consultar o catálogo: cobra do jeito antigo e não loga a mensagem da Stripe', async () => {
        const { provider } = build();
        const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
        const create = withCatalog(
          provider,
          jest.fn().mockRejectedValue(new Error('segredo do erro da Stripe')),
        );

        await provider.createCheckout({ ...full, priceLookupKey: LOOKUP_KEY });

        expect(create).toHaveBeenCalledTimes(1);
        expect(create.mock.calls[0][0].line_items[0].price_data.product_data).toEqual({
          name: 'Plano Pro',
        });
        expect(JSON.stringify(warn.mock.calls)).not.toContain('segredo');
        warn.mockRestore();
      });

      it('sem priceLookupKey não consulta o catálogo', async () => {
        const { provider } = build();
        const list = jest.fn();
        withCatalog(provider, list);

        await provider.createCheckout(full);

        expect(list).not.toHaveBeenCalled();
      });
    });

    it('adaptive pricing desligado: a Stripe não converte o valor para a moeda local do cliente', async () => {
      const { provider } = build();
      const create = withCreate(provider);

      await provider.createCheckout(full);

      expect(create.mock.calls[0][0].adaptive_pricing).toEqual({ enabled: false });
      expect(create.mock.calls[0][0].origin_context).toBe('web');
    });

    it('Stripe Tax desligado por padrão: sem automatic_tax', async () => {
      const { provider } = build();
      const create = withCreate(provider);

      await provider.createCheckout(full);

      expect(create.mock.calls[0][0]).not.toHaveProperty('automatic_tax');
    });

    it('STRIPE_TAX_ENABLED liga automatic_tax', async () => {
      const { provider } = build({ STRIPE_TAX_ENABLED: true as unknown as string });
      const create = withCreate(provider);

      await provider.createCheckout(full);

      expect(create.mock.calls[0][0].automatic_tax).toEqual({ enabled: true });
    });

    it('sem paymentId (chamada fora do fluxo) cai na referência composta e não manda Idempotency-Key', async () => {
      const { provider } = build();
      const create = withCreate(provider);

      await provider.createCheckout(params);

      const [body, options] = create.mock.calls[0];
      expect(body.client_reference_id).toBe(params.externalReference);
      expect(body).not.toHaveProperty('metadata');
      expect(options).toBeUndefined();
    });

    it.each(['sk_test_123', 'sk_live_123'])(
      'chave %s: mesmo comportamento, nenhuma trava de modo',
      async (key) => {
        const { provider } = build({ STRIPE_SECRET_KEY: key });
        const create = withCreate(provider);

        await expect(provider.createCheckout(full)).resolves.toBeDefined();
        expect(create).toHaveBeenCalledTimes(1);
      },
    );

    it('sessão sem URL: 503', async () => {
      const { provider } = build();
      (
        provider as unknown as { stripeClient: { checkout: { sessions: { create: unknown } } } }
      ).stripeClient = {
        checkout: { sessions: { create: jest.fn().mockResolvedValue({ id: 'cs', url: null }) } },
      } as never;

      await expect(provider.createCheckout(full)).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('onModuleInit', () => {
    it.each([
      ['sk_live_abc', 'live'],
      ['sk_test_abc', 'test'],
    ])('loga só o modo de %s, nunca a chave', (key, mode) => {
      const { provider } = build({ STRIPE_SECRET_KEY: key });
      const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();

      provider.onModuleInit();

      expect(log).toHaveBeenCalledTimes(1);
      const message = String(log.mock.calls[0][0]);
      expect(message).toContain(mode);
      expect(message).not.toContain(key);
      log.mockRestore();
    });

    it('sem chave não loga nada', () => {
      const { provider } = build({ STRIPE_SECRET_KEY: undefined });
      const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();

      provider.onModuleInit();

      expect(log).not.toHaveBeenCalled();
      log.mockRestore();
    });
  });

  describe('parseWebhookEvent', () => {
    const PAYMENT_ID = '11111111-1111-4111-8111-111111111111';

    // Dublê do SDK: devolve o evento já "verificado".
    function parse(
      stripeEvent: Record<string, unknown>,
      env: Record<string, string | number | undefined> = {},
    ) {
      const { provider } = build(env);
      const constructEvent = jest.fn().mockReturnValue(stripeEvent);
      (
        provider as unknown as { stripeClient: { webhooks: { constructEvent: unknown } } }
      ).stripeClient = { webhooks: { constructEvent } } as never;
      const result = provider.parseWebhookEvent({
        rawBody: Buffer.from('{}'),
        headers: { 'stripe-signature': 'good-sig' },
        query: {},
      });
      return { result, constructEvent };
    }

    const session = (overrides: Record<string, unknown> = {}) => ({
      id: 'cs_test_1',
      payment_status: 'paid',
      amount_total: 12345,
      currency: 'USD',
      client_reference_id: PAYMENT_ID,
      metadata: { payment_id: PAYMENT_ID },
      payment_intent: 'pi_1',
      ...overrides,
    });
    const ev = (type: string, object: Record<string, unknown>, id = 'evt_1') => ({
      id,
      type,
      data: { object },
    });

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

    it('WHEN a verificação de assinatura lança THEN recusa com 401, sem interpretar o corpo nem vazar o motivo', async () => {
      const { provider } = build();
      const constructEvent = jest.fn().mockImplementation(() => {
        throw new Error('Timestamp outside the tolerance zone');
      });
      (
        provider as unknown as { stripeClient: { webhooks: { constructEvent: unknown } } }
      ).stripeClient = { webhooks: { constructEvent } } as never;

      const attempt = provider.parseWebhookEvent({
        rawBody: Buffer.from('{}'),
        headers: { 'stripe-signature': 'bad-sig' },
        query: {},
      });
      await expect(attempt).rejects.toThrow(UnauthorizedException);
      await expect(attempt).rejects.not.toThrow(/tolerance/);
    });

    it('usa a tolerância configurada (padrão 300 s) na verificação', async () => {
      const a = parse(ev('customer.created', {}));
      await a.result;
      expect(a.constructEvent).toHaveBeenCalledWith(
        expect.any(Buffer),
        'good-sig',
        WEBHOOK_SECRET,
        300,
      );

      const b = parse(ev('customer.created', {}), { STRIPE_WEBHOOK_TOLERANCE_SECONDS: 60 });
      await b.result;
      expect(b.constructEvent).toHaveBeenCalledWith(
        expect.any(Buffer),
        'good-sig',
        WEBHOOK_SECRET,
        60,
      );
    });

    it('checkout.session.completed pago: CONFIRMED com id, valor e moeda na menor unidade', async () => {
      const { result } = parse(ev('checkout.session.completed', session()));

      expect(await result).toEqual({
        externalEventId: 'evt_1',
        eventType: 'checkout.session.completed',
        status: 'CONFIRMED',
        paymentId: PAYMENT_ID,
        externalReference: null,
        paymentExternalReference: 'cs_test_1',
        providerPaymentIntentId: 'pi_1',
        currency: 'usd',
        amountInMinor: 12345,
      });
    });

    it('moeda sem casas decimais: JPY 3000 fica 3000 (nunca /100)', async () => {
      const { result } = parse(
        ev('checkout.session.completed', session({ currency: 'jpy', amount_total: 3000 })),
      );
      expect(await result).toMatchObject({ currency: 'jpy', amountInMinor: 3000 });
    });

    it('moeda de 3 casas: BHD 1500 (1,500 BHD) fica 1500', async () => {
      const { result } = parse(
        ev('checkout.session.completed', session({ currency: 'bhd', amount_total: 1500 })),
      );
      expect(await result).toMatchObject({ currency: 'bhd', amountInMinor: 1500 });
    });

    it('payment_intent expandido (objeto) também vira id', async () => {
      const { result } = parse(
        ev('checkout.session.completed', session({ payment_intent: { id: 'pi_obj' } })),
      );
      expect((await result).providerPaymentIntentId).toBe('pi_obj');
    });

    it('completed "unpaid" (boleto/débito): IGNORED, só async_payment_succeeded confirma', async () => {
      const { result } = parse(
        ev('checkout.session.completed', session({ payment_status: 'unpaid' })),
      );
      expect(await result).toMatchObject({
        status: 'IGNORED',
        ignoredReason: 'async_payment_pending',
      });
    });

    it('async_payment_succeeded: CONFIRMED', async () => {
      const { result } = parse(ev('checkout.session.async_payment_succeeded', session()));
      expect(await result).toMatchObject({ status: 'CONFIRMED', paymentId: PAYMENT_ID });
    });

    it('async_payment_succeeded que não está paid não confirma', async () => {
      const { result } = parse(
        ev('checkout.session.async_payment_succeeded', session({ payment_status: 'unpaid' })),
      );
      expect((await result).status).toBe('IGNORED');
    });

    it('async_payment_failed: FAILED', async () => {
      const { result } = parse(
        ev('checkout.session.async_payment_failed', session({ payment_status: 'unpaid' })),
      );
      expect(await result).toMatchObject({ status: 'FAILED', paymentId: PAYMENT_ID });
    });

    it('checkout.session.expired: EXPIRED', async () => {
      const { result } = parse(
        ev('checkout.session.expired', session({ payment_status: 'unpaid' })),
      );
      expect(await result).toMatchObject({ status: 'EXPIRED', paymentId: PAYMENT_ID });
    });

    it('payment_intent.payment_failed: FAILED com o id do metadata e o payment_intent', async () => {
      const { result } = parse(
        ev('payment_intent.payment_failed', {
          id: 'pi_9',
          amount: 1990,
          currency: 'usd',
          metadata: { payment_id: PAYMENT_ID },
        }),
      );
      expect(await result).toMatchObject({
        status: 'FAILED',
        paymentId: PAYMENT_ID,
        providerPaymentIntentId: 'pi_9',
        amountInMinor: 1990,
      });
    });

    it('charge.refunded total: REVERSED refunded, casado pelo payment_intent', async () => {
      const { result } = parse(
        ev('charge.refunded', {
          id: 'ch_1',
          amount: 1990,
          amount_refunded: 1990,
          refunded: true,
          currency: 'usd',
          payment_intent: 'pi_1',
          metadata: {},
        }),
      );
      expect(await result).toMatchObject({
        status: 'REVERSED',
        reversalKind: 'refunded',
        providerPaymentIntentId: 'pi_1',
      });
    });

    it('charge.refunded parcial: IGNORED com motivo partial_refund', async () => {
      const { result } = parse(
        ev('charge.refunded', {
          id: 'ch_1',
          amount: 1990,
          amount_refunded: 500,
          refunded: false,
          currency: 'usd',
          payment_intent: 'pi_1',
        }),
      );
      expect(await result).toMatchObject({ status: 'IGNORED', ignoredReason: 'partial_refund' });
    });

    it('charge.dispute.created: REVERSED charged_back na abertura', async () => {
      const { result } = parse(
        ev('charge.dispute.created', {
          id: 'dp_1',
          amount: 1990,
          currency: 'usd',
          payment_intent: 'pi_1',
          status: 'needs_response',
        }),
      );
      expect(await result).toMatchObject({
        status: 'REVERSED',
        reversalKind: 'charged_back',
        providerPaymentIntentId: 'pi_1',
      });
    });

    it('charge.dispute.closed ganha: RESTORED', async () => {
      const { result } = parse(
        ev('charge.dispute.closed', {
          id: 'dp_1',
          amount: 1990,
          currency: 'usd',
          payment_intent: 'pi_1',
          status: 'won',
        }),
      );
      expect(await result).toMatchObject({ status: 'RESTORED', providerPaymentIntentId: 'pi_1' });
    });

    it('charge.dispute.closed perdida: IGNORED com motivo (já revogado na abertura)', async () => {
      const { result } = parse(
        ev('charge.dispute.closed', {
          id: 'dp_1',
          amount: 1990,
          currency: 'usd',
          payment_intent: 'pi_1',
          status: 'lost',
        }),
      );
      expect(await result).toMatchObject({
        status: 'IGNORED',
        ignoredReason: 'dispute_closed_lost',
      });
    });

    it('tipo não tratado: IGNORED sem motivo auditável', async () => {
      const { result } = parse(ev('customer.subscription.created', {}));
      const normalized = await result;
      expect(normalized.status).toBe('IGNORED');
      expect(normalized.ignoredReason).toBeUndefined();
    });

    it('formato composto de sessão antiga ("<userId>:<planId>:<paymentId>") continua aceito', async () => {
      const legacy = `user-1:plan-1:${PAYMENT_ID}`;
      const { result } = parse(
        ev('checkout.session.completed', session({ client_reference_id: legacy, metadata: {} })),
      );
      expect(await result).toMatchObject({ paymentId: null, externalReference: legacy });
    });

    it('client_reference_id fora de qualquer formato: sem id nem referência (nunca lança)', async () => {
      const { result } = parse(
        ev(
          'checkout.session.completed',
          session({ client_reference_id: 'formato-invalido', metadata: {} }),
        ),
      );
      expect(await result).toMatchObject({
        paymentId: null,
        externalReference: null,
        status: 'CONFIRMED',
      });
    });

    it('metadata.payment_id que não é uuid é ignorado (nada do payload é confiado às cegas)', async () => {
      const { result } = parse(
        ev(
          'checkout.session.completed',
          session({ client_reference_id: null, metadata: { payment_id: "'; DROP TABLE" } }),
        ),
      );
      expect((await result).paymentId).toBeNull();
    });

    it('nenhum log inclui o payload nem dados pessoais ao processar um evento', async () => {
      const logs = ['log', 'warn', 'error', 'debug', 'verbose'].map((m) =>
        jest.spyOn(Logger.prototype, m as 'log').mockImplementation(),
      );
      const { result } = parse(
        ev(
          'checkout.session.completed',
          session({ customer_details: { email: 'pessoa@example.com' } }),
        ),
      );
      await result;

      const printed = JSON.stringify(logs.flatMap((l) => l.mock.calls));
      expect(printed).not.toContain('pessoa@example.com');
      logs.forEach((l) => l.mockRestore());
    });
  });

  describe('retrieveCheckoutEvent (reconciliação)', () => {
    const PAYMENT_ID = '11111111-1111-4111-8111-111111111111';
    function withRetrieve(provider: StripeProvider, session: unknown) {
      const retrieve = jest.fn().mockResolvedValue(session);
      (provider as unknown as { stripeClient: unknown }).stripeClient = {
        checkout: { sessions: { retrieve } },
      };
      return retrieve;
    }
    const paid = {
      id: 'cs_test_1',
      payment_status: 'paid',
      amount_total: 1990,
      currency: 'brl',
      payment_intent: 'pi_1',
      metadata: { payment_id: PAYMENT_ID },
      client_reference_id: PAYMENT_ID,
    };

    it('sessão paga vira CONFIRMED com valor e moeda da Stripe (para o service conferir)', async () => {
      const { provider } = build();
      const retrieve = withRetrieve(provider, paid);

      await expect(provider.retrieveCheckoutEvent('cs_test_1')).resolves.toMatchObject({
        status: 'CONFIRMED',
        externalEventId: 'reconcile:cs_test_1',
        paymentId: PAYMENT_ID,
        paymentExternalReference: 'cs_test_1',
        providerPaymentIntentId: 'pi_1',
        amountInMinor: 1990,
        currency: 'brl',
      });
      expect(retrieve).toHaveBeenCalledWith('cs_test_1');
    });

    it('sessão não paga: null', async () => {
      const { provider } = build();
      withRetrieve(provider, { ...paid, payment_status: 'unpaid' });

      await expect(provider.retrieveCheckoutEvent('cs_test_1')).resolves.toBeNull();
    });
  });
});
