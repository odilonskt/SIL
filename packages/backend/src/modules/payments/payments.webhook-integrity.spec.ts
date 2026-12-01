import Stripe from 'stripe';
import { UnauthorizedException } from '@nestjs/common';
import { buildWebhookService, STRIPE_WEBHOOK_SECRET } from './payments.webhook-test-utils';

// Stripe com o StripeProvider verdadeiro: assinatura e tolerância de timestamp são as do SDK (HMAC sobre o corpo
// bruto), não um dublê. Nada disso pode ler o banco nem gravar WebhookEvent antes de a assinatura passar.
describe('PaymentsService webhook da Stripe: integridade da assinatura', () => {
  let ctx: Awaited<ReturnType<typeof buildWebhookService>>;
  const payload = JSON.stringify({
    id: 'evt_sig_1',
    object: 'event',
    type: 'customer.created',
    data: { object: { id: 'cus_1', email: 'pessoa@example.com' } },
  });
  const signed = (body: string, timestamp?: number, secret = STRIPE_WEBHOOK_SECRET) =>
    Stripe.webhooks.generateTestHeaderString({ payload: body, secret, timestamp });
  const nowSeconds = () => Math.floor(Date.now() / 1000);

  const expectUntouched = () => {
    expect(ctx.prisma.webhookEvent.upsert).not.toHaveBeenCalled();
    expect(ctx.prisma.webhookEvent.findUnique).not.toHaveBeenCalled();
    expect(ctx.prisma.payment.findUnique).not.toHaveBeenCalled();
    expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
    expect(ctx.eventCount()).toBe(0);
  };

  beforeEach(async () => {
    ctx = await buildWebhookService({ realStripe: true });
  });

  it('assinatura válida dentro da tolerância: aceita', async () => {
    await expect(
      ctx.service.handleStripeWebhook(Buffer.from(payload), signed(payload)),
    ).resolves.toEqual({ received: true, duplicate: false });
  });

  it('header ausente ou vazio: 401 sem ler banco nem gravar WebhookEvent', async () => {
    await expect(ctx.service.handleStripeWebhook(Buffer.from(payload), undefined)).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(ctx.service.handleStripeWebhook(Buffer.from(payload), '')).rejects.toThrow(
      UnauthorizedException,
    );
    expectUntouched();
  });

  it('assinatura feita com outro segredo: 401 sem tocar no banco', async () => {
    const forged = signed(payload, undefined, 'whsec_outro_segredo');

    await expect(ctx.service.handleStripeWebhook(Buffer.from(payload), forged)).rejects.toThrow(
      UnauthorizedException,
    );
    expectUntouched();
  });

  it('corpo adulterado depois de assinado: 401 sem tocar no banco', async () => {
    const header = signed(payload);
    const tampered = payload.replace('cus_1', 'cus_2');

    await expect(ctx.service.handleStripeWebhook(Buffer.from(tampered), header)).rejects.toThrow(
      UnauthorizedException,
    );
    expectUntouched();
  });

  it('timestamp fora da tolerância (replay de evento antigo, mesmo bem assinado): 401 genérico', async () => {
    const old = signed(payload, nowSeconds() - 3600);

    const attempt = ctx.service.handleStripeWebhook(Buffer.from(payload), old);

    await expect(attempt).rejects.toThrow(UnauthorizedException);
    await expect(attempt).rejects.toThrow('Assinatura do webhook da Stripe inválida');
    expectUntouched();
  });

  it('a tolerância vem de STRIPE_WEBHOOK_TOLERANCE_SECONDS: 10 min de atraso passa com 900 s e falha com o padrão', async () => {
    const tenMinutesAgo = signed(payload, nowSeconds() - 600);

    await expect(
      ctx.service.handleStripeWebhook(Buffer.from(payload), tenMinutesAgo),
    ).rejects.toThrow(UnauthorizedException);

    ctx.config.STRIPE_WEBHOOK_TOLERANCE_SECONDS = 900;
    await expect(
      ctx.service.handleStripeWebhook(Buffer.from(payload), tenMinutesAgo),
    ).resolves.toEqual({ received: true, duplicate: false });
  });

  it('um evento de tipo não tratado, bem assinado, responde 200 sem gravar WebhookEvent', async () => {
    await ctx.service.handleStripeWebhook(Buffer.from(payload), signed(payload));

    expect(ctx.eventCount()).toBe(0);
  });

  it('o erro de assinatura nunca vaza o corpo nem dados pessoais', async () => {
    const attempt = ctx.service.handleStripeWebhook(Buffer.from(payload), 't=1,v1=ff');

    await expect(attempt).rejects.not.toThrow(/pessoa@example.com|cus_1/);
  });
});
