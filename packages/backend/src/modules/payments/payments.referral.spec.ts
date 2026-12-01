import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from '../shared/mail/mail.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ReferralsService } from '../referrals/referrals.service';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { NormalizedPaymentEvent } from './interfaces/payment-provider.interface';
import { PaymentsService } from './payments.service';
import { CacheService } from '../shared/redis/cache.service';
import { PaymentProviderRegistry } from './payment-provider.registry';

const PLAN_ID = '3f1c2a52-8f3b-4f0e-9d58-0a6b1c2d3e4f';
const PENDING_ID = '11111111-1111-4111-8111-111111111111';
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
    planPrice: { findUnique: jest.fn().mockResolvedValue({ amountMinor: 10000 }) },
    subscription: { upsert: jest.fn(), findUnique: jest.fn().mockResolvedValue(null) },
    payment: {
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    webhookEvent: {
      upsert: jest.fn().mockResolvedValue({ id: 'evt-1', status: 'RECEIVED', attempts: 1 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn(),
    },
    user: { findUnique: jest.fn().mockResolvedValue({ email: 'u1@example.com' }) },
    auditLog: { create: jest.fn() },
    $transaction: jest.fn(),
    // Trava de linha da revogação por estorno (SELECT ... FOR UPDATE).
    $queryRaw: jest.fn(),
    referralSignup: { findUnique: jest.fn().mockResolvedValue(null) },
    referralConversion: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn() },
  };
  const env: Record<string, unknown> = {
    STRIPE_ENABLED_CURRENCIES: ['brl', 'usd'],
    STRIPE_CHECKOUT_TTL_MINUTES: 30,
    REFERRAL_DISCOUNT_PERCENT: 10,
  };
  const config = { get: jest.fn((k: string) => env[k]) } as unknown as ConfigService;
  prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) => cb(prisma));
  const referrals = new ReferralsService(prisma as unknown as PrismaService, config);
  const stripeProvider = {
    name: 'stripe' as const,
    createCheckout: jest.fn().mockResolvedValue({ checkoutUrl: 'https://checkout.stripe.com/x' }),
    parseWebhookEvent: jest.fn(),
  };
  const providerRegistry = new PaymentProviderRegistry([stripeProvider]);
  providerRegistry.onModuleInit();
  const mailService = {
    sendPaymentApprovedEmail: jest.fn(),
    sendPlanChangedEmail: jest.fn(),
    sendSubscriptionExpiringEmail: jest.fn(),
    sendSubscriptionExpiredEmail: jest.fn(),
  } as unknown as MailService;
  const service = new PaymentsService(
    prisma as unknown as PrismaService,
    config,
    referrals,
    providerRegistry,
    {
      remember: (_k: string, _t: number, load: () => unknown) => load(),
      invalidate: jest.fn(),
    } as unknown as CacheService,
    { revokePaidPlan: jest.fn() } as unknown as PlanAccessService,
    mailService,
  );
  return { prisma, service, stripeProvider };
}

const chargedMinor = (stripeProvider: ReturnType<typeof build>['stripeProvider']) =>
  stripeProvider.createCheckout.mock.calls[0][0].amount as number;

describe('checkout com indicação', () => {
  it('sem indicação cobra o preço cheio', async () => {
    const { service, stripeProvider } = build();
    await service.createCheckout('u1', PLAN_ID);
    expect(chargedMinor(stripeProvider)).toBe(10000);
  });

  it('primeira compra de indicado: 90,00 e external_reference intacto', async () => {
    const { prisma, service, stripeProvider } = build();
    prisma.referralSignup.findUnique.mockResolvedValue({ id: 's1' });
    await service.createCheckout('u1', PLAN_ID);
    expect(chargedMinor(stripeProvider)).toBe(9000);
    expect(stripeProvider.createCheckout.mock.calls[0][0].externalReference).toMatch(
      new RegExp(`^u1:${PLAN_ID}:[0-9a-f-]{36}$`),
    );
  });

  it('segunda compra (pagamento confirmado) volta ao preço cheio', async () => {
    const { prisma, service, stripeProvider } = build();
    prisma.referralSignup.findUnique.mockResolvedValue({ id: 's1' });
    prisma.payment.findFirst.mockResolvedValue({ id: 'old' });
    await service.createCheckout('u1', PLAN_ID);
    expect(chargedMinor(stripeProvider)).toBe(10000);
  });

  it('segunda compra (conversão existente) volta ao preço cheio', async () => {
    const { prisma, service, stripeProvider } = build();
    prisma.referralSignup.findUnique.mockResolvedValue({ id: 's1' });
    prisma.referralConversion.findUnique.mockResolvedValue({ id: 'cv' });
    await service.createCheckout('u1', PLAN_ID);
    expect(chargedMinor(stripeProvider)).toBe(10000);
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

describe('prazo da sessão de pagamento', () => {
  afterEach(() => jest.useRealTimers());

  it.each([false, true])(
    'toda sessão tem id e prazo: expiresAt gravado, enviado à Stripe e devolvido (indicado=%s)',
    async (referred) => {
      jest.useFakeTimers({ now: NOW });
      const { prisma, service, stripeProvider } = build();
      if (referred) prisma.referralSignup.findUnique.mockResolvedValue({ id: 's1' });

      const result = await service.createCheckout('u1', PLAN_ID);

      const { data } = prisma.payment.create.mock.calls[0][0];
      expect(data.expiresAt).toEqual(new Date(NOW + 31 * 60 * 1000));
      expect(stripeProvider.createCheckout.mock.calls[0][0].expiresAt).toEqual(data.expiresAt);
      expect(result).toMatchObject({ transactionId: data.id, expiresAt: data.expiresAt });
    },
  );
});

describe('conversão no webhook', () => {
  const confirmed = (overrides: Partial<NormalizedPaymentEvent> = {}): NormalizedPaymentEvent => ({
    externalEventId: 'evt_1',
    eventType: 'checkout.session.completed',
    status: 'CONFIRMED',
    paymentId: PENDING_ID,
    externalReference: `u1:${PLAN_ID}:${PENDING_ID}`,
    paymentExternalReference: 'cs_1',
    providerPaymentIntentId: 'pi_1',
    currency: 'brl',
    amountInMinor: 9000,
    ...overrides,
  });

  /** O Payment PENDING que o checkout gravou: o webhook só ativa se o evento bater com ele. */
  const local = (overrides: Record<string, unknown> = {}) => ({
    id: PENDING_ID,
    userId: 'u1',
    provider: 'stripe',
    status: 'PENDING',
    kind: 'PLAN',
    planId: PLAN_ID,
    currency: 'brl',
    amountInMinor: 9000,
    externalReference: `pending:${PENDING_ID}`,
    createdAt: new Date(),
    confirmedAt: null,
    ...overrides,
  });

  async function deliver(
    ctx: ReturnType<typeof build>,
    event: NormalizedPaymentEvent,
    row: Record<string, unknown> = local(),
  ) {
    ctx.prisma.payment.findUnique.mockResolvedValue(row);
    ctx.stripeProvider.parseWebhookEvent.mockResolvedValue(event);
    return ctx.service.handleStripeWebhook(Buffer.from('{}'), 'sig');
  }

  it('pagamento confirmado de indicado gera conversão com o desconto pago', async () => {
    const ctx = build();
    ctx.prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });

    await deliver(ctx, confirmed());

    expect(ctx.prisma.referralConversion.upsert).toHaveBeenCalledWith({
      where: { paymentId: PENDING_ID },
      update: {},
      create: expect.objectContaining({
        referredUserId: 'u1',
        referralCodeId: 'c1',
        planId: PLAN_ID,
        amountCents: 9000,
        discountCents: 1000,
      }),
    });
    // ordem: conversão depois de confirmar o Payment e ativar a assinatura
    expect(ctx.prisma.payment.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      ctx.prisma.referralConversion.upsert.mock.invocationCallOrder[0],
    );
    expect(ctx.prisma.subscription.upsert).toHaveBeenCalled();
  });

  it('preço cheio do PlanPrice (BRL) diverge de Plan.priceInCents: sem desconto, conversão com discountCents 0', async () => {
    const ctx = build();
    ctx.prisma.plan.findUnique.mockResolvedValue({ ...PLAN, priceInCents: 12000 });
    ctx.prisma.planPrice.findUnique.mockResolvedValue({ amountMinor: 10000 });
    ctx.prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });

    await deliver(ctx, confirmed({ amountInMinor: 10000 }), local({ amountInMinor: 10000 }));

    expect(ctx.prisma.planPrice.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { planId_currency: { planId: PLAN_ID, currency: 'brl' } } }),
    );
    expect(ctx.prisma.referralConversion.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ amountCents: 10000, discountCents: 0 }),
      }),
    );
  });

  it('a violação de unicidade de um webhook repetido é absorvida (mesmo paymentId)', async () => {
    const ctx = build();
    ctx.prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
    ctx.prisma.referralConversion.upsert.mockRejectedValueOnce(
      Object.assign(new Error('u'), { code: 'P2002' }),
    );

    await expect(deliver(ctx, confirmed())).resolves.toEqual({ received: true, duplicate: false });
    expect(ctx.prisma.referralConversion.upsert.mock.calls[0][0].where.paymentId).toBe(PENDING_ID);
  });

  it('usuário sem indicação não gera conversão', async () => {
    const ctx = build();

    await deliver(ctx, confirmed({ amountInMinor: 10000 }), local({ amountInMinor: 10000 }));

    expect(ctx.prisma.referralConversion.upsert).not.toHaveBeenCalled();
  });

  it('desconto reutilizado (conversão de outro pagamento): ativa o plano, audita e não cria conversão', async () => {
    const ctx = build();
    ctx.prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
    ctx.prisma.referralConversion.findUnique.mockResolvedValue({ paymentId: 'outro' });

    await deliver(ctx, confirmed());

    expect(ctx.prisma.subscription.upsert).toHaveBeenCalled();
    expect(ctx.prisma.referralConversion.upsert).not.toHaveBeenCalled();
    expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'REFERRAL_DISCOUNT_REUSED',
        entityId: PENDING_ID,
        userId: 'u1',
      }),
    });
  });

  it('repetição do mesmo pagamento (conversão com o mesmo paymentId) não audita reuso', async () => {
    const ctx = build();
    ctx.prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
    ctx.prisma.referralConversion.findUnique.mockResolvedValue({ paymentId: PENDING_ID });

    await deliver(ctx, confirmed());

    expect(ctx.prisma.auditLog.create).not.toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'REFERRAL_DISCOUNT_REUSED' }),
    });
  });

  it('valor divergente do gravado no checkout: não ativa nem converte', async () => {
    const ctx = build();
    ctx.prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });

    await deliver(ctx, confirmed({ amountInMinor: 1 }));

    expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
    expect(ctx.prisma.referralConversion.upsert).not.toHaveBeenCalled();
    expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'PAYMENT_AMOUNT_MISMATCH' }),
    });
  });

  it('pagamento em outra moeda ativa o plano, mas não gera conversão (a indicação é em centavos de real)', async () => {
    const ctx = build();
    ctx.prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });

    await deliver(ctx, confirmed({ currency: 'usd' }), local({ currency: 'usd' }));

    expect(ctx.prisma.subscription.upsert).toHaveBeenCalled();
    expect(ctx.prisma.referralConversion.upsert).not.toHaveBeenCalled();
  });

  it.each([
    ['FAILED', 'payment_intent.payment_failed'],
    ['EXPIRED', 'checkout.session.expired'],
    ['REVERSED', 'charge.refunded'],
  ] as const)('evento %s nunca gera conversão', async (status, eventType) => {
    const ctx = build();
    ctx.prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });

    await deliver(
      ctx,
      confirmed({ status, eventType, reversalKind: 'refunded' }),
      local({ status: 'CONFIRMED' }),
    );

    expect(ctx.prisma.referralConversion.upsert).not.toHaveBeenCalled();
  });

  describe('falha ao registrar a conversão (depois do commit)', () => {
    const boom = new Error('banco fora');

    it('o evento volta a FAILED e o erro sobe, para a Stripe reentregar', async () => {
      const ctx = build();
      ctx.prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
      ctx.prisma.referralConversion.upsert.mockRejectedValue(boom);

      await expect(deliver(ctx, confirmed())).rejects.toThrow('banco fora');

      expect(ctx.prisma.webhookEvent.update).toHaveBeenCalledWith({
        where: { id: 'evt-1' },
        data: { status: 'FAILED', lastError: 'banco fora' },
      });
      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
    });

    it('na reentrega com o Payment já CONFIRMED a conversão é refeita, sem reativar o plano', async () => {
      const ctx = build();
      ctx.prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });

      await deliver(ctx, confirmed(), local({ status: 'CONFIRMED' }));

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.prisma.referralConversion.upsert).toHaveBeenCalledTimes(1);
    });

    it('passado o teto de tentativas o erro é tratado como permanente: 200 e evento FAILED', async () => {
      const ctx = build();
      ctx.prisma.webhookEvent.upsert.mockResolvedValue({
        id: 'evt-1',
        status: 'FAILED',
        attempts: 5,
      });
      ctx.prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
      ctx.prisma.referralConversion.upsert.mockRejectedValue(boom);

      await expect(deliver(ctx, confirmed(), local({ status: 'CONFIRMED' }))).resolves.toEqual({
        received: true,
        duplicate: false,
      });
      expect(ctx.prisma.webhookEvent.update).toHaveBeenCalledWith({
        where: { id: 'evt-1' },
        data: expect.objectContaining({ status: 'FAILED' }),
      });
    });
  });
});
