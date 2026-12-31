import { createHmac } from 'node:crypto';
import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import {
  buildWebhookService,
  MP_PAYMENT_ID,
  MP_WEBHOOK_SECRET,
  PAYMENT_ID,
  PLAN,
} from './payments.webhook-test-utils';

// Webhook com o MercadoPagoProvider verdadeiro (só o `fetch` é dublê). Nada pode ler o banco, gravar WebhookEvent
// nem consultar a API antes de a assinatura passar.
describe('Webhook do Mercado Pago: integridade', () => {
  let ctx: Awaited<ReturnType<typeof buildWebhookService>>;
  let fetchMock: jest.Mock;
  const originalFetch = global.fetch;

  const signed = (dataId = MP_PAYMENT_ID, secret = MP_WEBHOOK_SECRET, ts = Date.now()) => {
    const v1 = createHmac('sha256', secret)
      .update(`id:${dataId};request-id:req-1;ts:${ts};`)
      .digest('hex');
    return { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': 'req-1' };
  };
  const notify = (headers: Record<string, string>, dataId = MP_PAYMENT_ID, type = 'payment') =>
    ctx.service.handleWebhook({ headers, query: { 'data.id': dataId, type } });
  const apiReturns = (overrides: Record<string, unknown> = {}) =>
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          id: Number(MP_PAYMENT_ID),
          status: 'approved',
          status_detail: 'accredited',
          transaction_amount: 99,
          currency_id: 'BRL',
          external_reference: PAYMENT_ID,
          ...overrides,
        }),
      ),
    );
  const expectUntouched = () => {
    expect(fetchMock).not.toHaveBeenCalled();
    expect(ctx.prisma.webhookEvent.upsert).not.toHaveBeenCalled();
    expect(ctx.prisma.payment.findUnique).not.toHaveBeenCalled();
    expect(ctx.eventCount()).toBe(0);
  };

  beforeEach(async () => {
    ctx = await buildWebhookService({ realProvider: true });
    ctx.prisma.plan.findUnique.mockResolvedValue(PLAN);
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('assinatura válida: consulta o pagamento na API e ativa', async () => {
    ctx.seedCheckout();
    apiReturns();

    await expect(notify(signed())).resolves.toEqual({ received: true, duplicate: false });

    expect(fetchMock.mock.calls[0][0]).toBe(
      `https://api.mercadopago.com/v1/payments/${MP_PAYMENT_ID}`,
    );
    expect(ctx.getPayment()?.status).toBe('CONFIRMED');
  });

  it.each([
    ['outro segredo', () => signed(MP_PAYMENT_ID, 'outro')],
    ['id adulterado', () => signed('999')],
    ['ts fora da janela', () => signed(MP_PAYMENT_ID, MP_WEBHOOK_SECRET, Date.now() - 2 * 864e5)],
  ])('%s: 401 sem tocar em API nem banco', async (_n, headers) => {
    await expect(notify(headers())).rejects.toThrow(UnauthorizedException);
    expectUntouched();
  });

  it('dez assinaturas inválidas na mesma hora: um único alerta ao dono', async () => {
    ctx.config.PAYMENT_ALERT_EMAIL = 'dono@example.com';

    for (let i = 0; i < 15; i += 1) {
      await expect(notify(signed(MP_PAYMENT_ID, 'outro'))).rejects.toThrow(UnauthorizedException);
    }

    expect(ctx.mailService.sendPaymentAlertEmail).toHaveBeenCalledTimes(1);
  });

  it('id que não é numérico não vai para a URL da API', async () => {
    await expect(notify(signed('1/../x'), '1/../x')).rejects.toThrow('inválido');
    expectUntouched();
  });

  it('tópico diferente de payment: 200 sem efeito', async () => {
    await expect(notify(signed(), MP_PAYMENT_ID, 'merchant_order')).resolves.toEqual({
      received: true,
      duplicate: false,
    });
    expectUntouched();
  });

  it('API fora do ar: 503 (o Mercado Pago reentrega) sem gravar evento', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 500 }));

    await expect(notify(signed())).rejects.toThrow(ServiceUnavailableException);

    expect(ctx.eventCount()).toBe(0);
  });
});
