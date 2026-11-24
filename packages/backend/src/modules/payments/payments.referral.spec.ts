import { createHmac } from 'node:crypto';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from '../shared/mail/mail.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ReferralsService } from '../referrals/referrals.service';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { PaymentsService } from './payments.service';
import { CacheService } from '../shared/redis/cache.service';
import { PaymentProviderRegistry } from './payment-provider.registry';
import { MercadoPagoProvider } from './providers/mercadopago.provider';

const SECRET = 'webhook-secret';
const PLAN_ID = '3f1c2a52-8f3b-4f0e-9d58-0a6b1c2d3e4f';
const PLAN = {
  id: PLAN_ID,
  isActive: true,
  name: 'Pro',
  priceInCents: 10000,
  billingCycle: 'MONTHLY',
};

function build() {
  const prisma = {
    plan: { findUnique: jest.fn().mockResolvedValue(PLAN) },
    subscription: { upsert: jest.fn(), findUnique: jest.fn().mockResolvedValue(null) },
    payment: {
      upsert: jest.fn().mockResolvedValue({ id: 'pay-1' }),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({ id: 'pay-1' }),
    },
    webhookEvent: {
      upsert: jest.fn().mockResolvedValue({ id: 'evt-1', status: 'RECEIVED' }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn(),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    user: { findUnique: jest.fn().mockResolvedValue({ email: 'u1@example.com' }) },
    auditLog: { create: jest.fn() },
    $transaction: jest.fn(),
    // pg_advisory_xact_lock do webhook: o fake serializa tudo, então só aceita a chamada.
    $executeRaw: jest.fn().mockResolvedValue(1),
    referralSignup: { findUnique: jest.fn().mockResolvedValue(null) },
    referralConversion: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn() },
  };
  const env: Record<string, unknown> = {
    MERCADOPAGO_ACCESS_TOKEN: 'tok',
    REFERRAL_DISCOUNT_PERCENT: 10,
  };
  const config = { get: jest.fn((k: string) => env[k]) } as unknown as ConfigService;
  prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) => cb(prisma));
  const referrals = new ReferralsService(prisma as unknown as PrismaService, config);
  const mercadoPagoProvider = new MercadoPagoProvider(config);
  const providerRegistry = new PaymentProviderRegistry([mercadoPagoProvider]);
  providerRegistry.onModuleInit();
  const mailService = {
    sendPaymentApprovedEmail: jest.fn(),
    sendPaymentFailedEmail: jest.fn(),
    sendPlanChangedEmail: jest.fn(),
    sendSubscriptionExpiringEmail: jest.fn(),
    sendSubscriptionExpiredEmail: jest.fn(),
  } as unknown as MailService;
  const service = new PaymentsService(
    prisma as unknown as PrismaService,
    config,
    referrals,
    mercadoPagoProvider,
    providerRegistry,
    {
      remember: (_k: string, _t: number, load: () => unknown) => load(),
      invalidate: jest.fn(),
    } as unknown as CacheService,
    { revokePaidPlan: jest.fn() } as unknown as PlanAccessService,
    mailService,
  );
  const fetchMock = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ id: 'pref', init_point: 'https://mp/checkout', sandbox_init_point: 's' }),
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return { prisma, service, fetchMock };
}

const sentBody = (fetchMock: jest.Mock) => JSON.parse(fetchMock.mock.calls[0][1].body);

describe('checkout com indicação', () => {
  it('sem indicação o unit_price é o preço cheio', async () => {
    const { service, fetchMock } = build();
    await service.createCheckout('u1', PLAN_ID);
    expect(sentBody(fetchMock).items[0].unit_price).toBe(100);
  });

  it('primeira compra de indicado: 90,00 e external_reference intacto', async () => {
    const { prisma, service, fetchMock } = build();
    prisma.referralSignup.findUnique.mockResolvedValue({ id: 's1' });
    await service.createCheckout('u1', PLAN_ID);
    const body = sentBody(fetchMock);
    expect(body.items[0].unit_price).toBe(90);
    expect(body.external_reference).toMatch(new RegExp(`^u1:${PLAN_ID}:[0-9a-f-]{36}$`));
  });

  it('segunda compra (pagamento confirmado) volta ao preço cheio', async () => {
    const { prisma, service, fetchMock } = build();
    prisma.referralSignup.findUnique.mockResolvedValue({ id: 's1' });
    prisma.payment.findFirst.mockResolvedValue({ id: 'old' });
    await service.createCheckout('u1', PLAN_ID);
    expect(sentBody(fetchMock).items[0].unit_price).toBe(100);
  });

  it('segunda compra (conversão existente) volta ao preço cheio', async () => {
    const { prisma, service, fetchMock } = build();
    prisma.referralSignup.findUnique.mockResolvedValue({ id: 's1' });
    prisma.referralConversion.findUnique.mockResolvedValue({ id: 'cv' });
    await service.createCheckout('u1', PLAN_ID);
    expect(sentBody(fetchMock).items[0].unit_price).toBe(100);
  });

  it('campos de preço/desconto/código vindos do cliente são rejeitados pelo DTO', async () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true });
    const meta = { type: 'body', metatype: CreateCheckoutDto } as const;
    for (const extra of [{ price: 1 }, { discount: 99 }, { code: 'ABCDEFGH' }]) {
      await expect(pipe.transform({ planId: PLAN_ID, ...extra }, meta)).rejects.toMatchObject({
        status: 400,
      });
    }
  });
});

const NOW = Date.parse('2026-01-01T12:00:00.000Z');

describe('validade da preferência', () => {
  afterEach(() => jest.useRealTimers());

  it.each([false, true])('toda preferência expira em ~60 min (indicado=%s)', async (referred) => {
    jest.useFakeTimers({ now: NOW });
    const { prisma, service, fetchMock } = build();
    if (referred) prisma.referralSignup.findUnique.mockResolvedValue({ id: 's1' });
    await service.createCheckout('u1', PLAN_ID);
    const body = sentBody(fetchMock);
    expect(body.expires).toBe(true);
    expect(body.expiration_date_to).toMatch(/\.\d{3}\+00:00$/);
    expect(body.expiration_date_from).toMatch(/\.\d{3}\+00:00$/);
    expect(Date.parse(body.expiration_date_from)).toBe(NOW - 60 * 1000);
    expect(Date.parse(body.expiration_date_to)).toBe(NOW + 60 * 60 * 1000);
    expect(body.external_reference).toMatch(new RegExp(`^u1:${PLAN_ID}:[0-9a-f-]{36}$`));
  });
});

describe('conversão no webhook', () => {
  // O Mercado Pago só ativa com o Payment PENDING do checkout (3º segmento do external_reference).
  const PENDING_ID = '11111111-1111-4111-8111-111111111111';
  const approved = (amount: number) => ({
    id: 999,
    status: 'approved',
    transaction_amount: amount,
    currency_id: 'BRL',
    external_reference: `u1:${PLAN_ID}:${PENDING_ID}`,
  });

  // Faz o fake devolver a linha PENDING do checkout (promovida via `payment.update`).
  const withPending = (prisma: ReturnType<typeof build>['prisma']) =>
    prisma.payment.findFirst.mockResolvedValue({ id: 'pay-1' });

  async function activate(service: PaymentsService, payment: unknown) {
    await (
      service as unknown as { processMercadoPagoPayment: (p: unknown) => Promise<unknown> }
    ).processMercadoPagoPayment(payment);
  }

  it('pagamento aprovado de indicado gera conversão com o desconto pago', async () => {
    const { prisma, service } = build();
    withPending(prisma);
    prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
    await activate(service, approved(90));
    expect(prisma.referralConversion.upsert).toHaveBeenCalledWith({
      where: { paymentId: 'pay-1' },
      update: {},
      create: expect.objectContaining({
        referredUserId: 'u1',
        referralCodeId: 'c1',
        planId: PLAN_ID,
        amountCents: 9000,
        discountCents: 1000,
      }),
    });
    // ordem: conversão depois da promoção do Payment PENDING
    expect(prisma.payment.update.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.referralConversion.upsert.mock.invocationCallOrder[0],
    );
  });

  it('webhook repetido não duplica: segunda chamada usa o mesmo paymentId e a violação é absorvida', async () => {
    const { prisma, service } = build();
    withPending(prisma);
    prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
    prisma.referralConversion.upsert
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(Object.assign(new Error('u'), { code: 'P2002' }));
    await activate(service, approved(90));
    await expect(activate(service, approved(90))).resolves.toBeUndefined();
    const keys = prisma.referralConversion.upsert.mock.calls.map((c) => c[0].where.paymentId);
    expect(keys).toEqual(['pay-1', 'pay-1']);
  });

  it('usuário sem indicação não gera conversão', async () => {
    const { prisma, service } = build();
    withPending(prisma);
    await activate(service, approved(100));
    expect(prisma.referralConversion.upsert).not.toHaveBeenCalled();
  });

  it('desconto reutilizado (conversão de outro pagamento): ativa o plano, audita e não cria conversão', async () => {
    const { prisma, service } = build();
    withPending(prisma);
    prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
    prisma.referralConversion.findUnique.mockResolvedValue({ paymentId: 'outro' });
    await activate(service, approved(90));
    expect(prisma.subscription.upsert).toHaveBeenCalled();
    expect(prisma.referralConversion.upsert).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'REFERRAL_DISCOUNT_REUSED',
        entityId: 'pay-1',
        userId: 'u1',
      }),
    });
  });

  it('pago abaixo do preço sem ReferralSignup não ativa o plano: divergência auditada, sem conversão', async () => {
    const { prisma, service } = build();
    withPending(prisma);
    await activate(service, approved(90));
    expect(prisma.subscription.upsert).not.toHaveBeenCalled();
    expect(prisma.referralConversion.upsert).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'PAYMENT_AMOUNT_MISMATCH' }),
    });
  });

  it('primeira compra com desconto grava a conversão e não audita reuso', async () => {
    const { prisma, service } = build();
    withPending(prisma);
    prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
    await activate(service, approved(90));
    expect(prisma.referralConversion.upsert).toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'REFERRAL_DISCOUNT_REUSED' }),
    });
  });

  it('webhook repetido do mesmo pagamento (conversão com o mesmo paymentId) não audita reuso', async () => {
    const { prisma, service } = build();
    withPending(prisma);
    prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
    prisma.referralConversion.findUnique.mockResolvedValue({ paymentId: 'pay-1' });
    await activate(service, approved(90));
    expect(prisma.auditLog.create).not.toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'REFERRAL_DISCOUNT_REUSED' }),
    });
  });

  it.each(['pending', 'rejected', 'refunded'])(
    'pagamento %s via webhook nunca gera conversão',
    async (status) => {
      const { prisma, service, fetchMock } = build();
      withPending(prisma);
      (service as unknown as { configService: { get: unknown } }).configService.get = (
        k: string,
      ) => (k === 'MERCADOPAGO_WEBHOOK_SECRET' ? SECRET : 'tok');
      prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
      fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ...approved(90), status }) });
      const ts = String(Math.floor(Date.now() / 1000));
      const hash = createHmac('sha256', SECRET)
        .update(`id:1001;request-id:r1;ts:${ts};`)
        .digest('hex');
      await service.handleMercadoPagoWebhook({
        dataId: '1001',
        xSignature: `ts=${ts},v1=${hash}`,
        xRequestId: 'r1',
      });
      expect(prisma.referralConversion.upsert).not.toHaveBeenCalled();
    },
  );
});
