import { createHmac } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CreateCheckoutParams } from '../domain/payment.ports';
import { MercadoPagoProvider } from './mercadopago.provider';

const PAYMENT_ID = '11111111-1111-4111-8111-111111111111';

const params: CreateCheckoutParams = {
  paymentId: PAYMENT_ID,
  amountInMinor: 9990,
  currency: 'brl',
  description: 'Profissional',
  payerEmail: 'user@example.com',
  successUrl: 'https://app.example.com/ok',
  failureUrl: 'https://app.example.com/falha',
  pendingUrl: 'https://app.example.com/pendente',
  expiresAt: new Date('2026-11-10T13:00:00.000Z'),
};

describe('MercadoPagoProvider', () => {
  let fetchMock: jest.Mock;
  const originalFetch = global.fetch;
  const env: Record<string, string> = {
    MERCADOPAGO_ACCESS_TOKEN: 'TEST-synthetic',
    API_BASE_URL: 'https://api.example.com',
  };
  const provider = new MercadoPagoProvider({
    get: (key: string) => env[key],
  } as unknown as ConfigService);
  const reply = (body: unknown) => fetchMock.mockResolvedValue(new Response(JSON.stringify(body)));

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('cria a preferência com valor em reais, idempotência e só o Payment.id como referência', async () => {
    reply({ init_point: 'https://mp.example/checkout' });

    await expect(provider.createCheckout(params)).resolves.toEqual({
      checkoutUrl: 'https://mp.example/checkout',
    });

    const [url, init] = fetchMock.mock.calls[0];
    const days = (Date.parse(JSON.parse(init.body).date_of_expiration) - Date.now()) / 864e5;
    expect(Math.round(days)).toBe(3);
    expect(url).toBe('https://api.mercadopago.com/checkout/preferences');
    expect(init.headers).toMatchObject({
      'X-Idempotency-Key': PAYMENT_ID,
      Authorization: 'Bearer TEST-synthetic',
    });
    expect(JSON.parse(init.body)).toMatchObject({
      items: [{ unit_price: 99.9, quantity: 1, currency_id: 'BRL' }],
      payer: { email: 'user@example.com' },
      external_reference: PAYMENT_ID,
      statement_descriptor: 'SIL',
      back_urls: { pending: params.pendingUrl },
      expiration_date_to: '2026-11-10T13:00:00.000+00:00',
      // Boleto/Pix gerado vence em 3 dias: cabe na janela de 7 dias da reconciliação.
      date_of_expiration: expect.any(String),
      notification_url:
        'https://api.example.com/api/v1/payments/webhooks/mercadopago?source_news=webhooks',
    });
  });

  it.each([
    ['https://app.example.com/ok', 'approved'],
    ['http://localhost:3000/ok', undefined],
  ])('auto_return só com retorno https (%s)', async (successUrl, autoReturn) => {
    reply({ init_point: 'https://mp.example/checkout' });

    await provider.createCheckout({ ...params, successUrl });

    const [, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    expect((JSON.parse(init.body) as { auto_return?: string }).auto_return).toBe(autoReturn);
  });

  it('erro do Mercado Pago vira 503 sem repassar o corpo', async () => {
    fetchMock.mockResolvedValue(new Response('{"message":"interno"}', { status: 400 }));

    const attempt = provider.createCheckout(params);

    await expect(attempt).rejects.toThrow(ServiceUnavailableException);
    await expect(attempt).rejects.not.toThrow('interno');
  });

  it.each([
    ['approved', 'accredited', { status: 'CONFIRMED', partiallyRefunded: false }],
    ['approved', 'partially_refunded', { status: 'CONFIRMED', partiallyRefunded: true }],
    ['rejected', 'cc_rejected_other_reason', { status: 'FAILED' }],
    ['cancelled', 'expired', { status: 'FAILED' }],
    ['refunded', 'refunded', { status: 'REVERSED', reversalKind: 'refunded' }],
    ['charged_back', 'in_process', { status: 'REVERSED', disputeLost: false }],
    ['charged_back', 'settled', { status: 'REVERSED', disputeLost: true }],
    ['charged_back', 'reimbursed', { status: 'RESTORED' }],
    ['pending', 'pending_waiting_transfer', { status: 'PENDING' }],
  ])('%s/%s é traduzido para o domínio', async (status, status_detail, expected) => {
    // Tradução testada pela porta pública: a notificação consulta o pagamento.
    reply({
      id: 1001,
      status,
      status_detail,
      transaction_amount: 99.9,
      currency_id: 'BRL',
      external_reference: PAYMENT_ID,
    });
    env.MERCADOPAGO_WEBHOOK_SECRET = 'segredo';
    const ts = Date.now();
    const v1 = createHmac('sha256', 'segredo')
      .update(`id:1001;request-id:r;ts:${ts};`)
      .digest('hex');

    await expect(
      provider.parseNotification({
        headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': 'r' },
        query: { 'data.id': '1001', type: 'payment' },
      }),
    ).resolves.toMatchObject({
      ...expected,
      eventId: `1001:${status}:${status_detail}`,
      providerPaymentId: '1001',
      paymentId: PAYMENT_ID,
      amountInMinor: 9990,
      currency: 'brl',
    });
  });

  it('reconciliação busca pelo Payment.id e só devolve pagamento aprovado', async () => {
    reply({ results: [{ id: 1, status: 'rejected', transaction_amount: 1 }] });

    await expect(provider.findApprovedPayment(PAYMENT_ID)).resolves.toBeNull();

    expect(fetchMock.mock.calls[0][0]).toContain(`external_reference=${PAYMENT_ID}`);
  });
});
