import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { ReferralsService } from '../../referrals/referrals.service';
import { MailService } from '../../shared/mail/mail.service';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { CacheService } from '../../shared/redis/cache.service';
import { PaymentProvider } from '../domain/payment.ports';
import { PaymentProviderRegistry } from './payment-provider.registry';
import { PaymentsService } from './payments.service';

// Passthrough: sem Redis nos testes, o cache sempre chama o loader.
const cacheMock = {
  remember: jest.fn((_key: string, _ttl: number, load: () => unknown) => load()),
  invalidate: jest.fn(),
};

interface PrismaMock {
  webhookEvent: { upsert: jest.Mock };
  plan: { findUnique: jest.Mock; findMany: jest.Mock };
  planPrice: { findUnique: jest.Mock };
  subscription: { findUnique: jest.Mock };
  payment: { create: jest.Mock; update: jest.Mock; findUnique: jest.Mock; findMany: jest.Mock };
  user: { findUnique: jest.Mock };
}

describe('PaymentsService', () => {
  let service: PaymentsService;
  let prisma: PrismaMock;
  let provider: {
    name: 'mercadopago';
    createCheckout: jest.Mock;
    parseNotification: jest.Mock;
    findApprovedPayment: jest.Mock;
  };
  const referrals = { referralDiscountFor: jest.fn(), recordConversion: jest.fn() };

  beforeEach(async () => {
    prisma = {
      webhookEvent: { upsert: jest.fn() },
      plan: { findUnique: jest.fn(), findMany: jest.fn() },
      planPrice: { findUnique: jest.fn() },
      subscription: { findUnique: jest.fn() },
      payment: {
        create: jest.fn(),
        update: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
      },
      user: { findUnique: jest.fn().mockResolvedValue({ email: 'user@example.com' }) },
    };
    provider = {
      name: 'mercadopago',
      createCheckout: jest.fn(),
      parseNotification: jest.fn(),
      findApprovedPayment: jest.fn(),
    };
    const providerRegistry = new PaymentProviderRegistry([provider as unknown as PaymentProvider]);
    providerRegistry.onModuleInit();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: PrismaService, useValue: prisma },
        { provide: ReferralsService, useValue: referrals },
        { provide: PlanAccessService, useValue: { revokePaidPlan: jest.fn() } },
        { provide: ConfigService, useValue: { get: jest.fn() } },
        { provide: PaymentProviderRegistry, useValue: providerRegistry },
        { provide: MailService, useValue: {} },
        { provide: CacheService, useValue: cacheMock },
      ],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
  });

  describe('getMySubscription: teste grátis do cadastro (BR-PAY-022)', () => {
    const sub = (providerName: string | null, tier: string, expiresAt: Date | null) => ({
      status: 'ACTIVE',
      startedAt: new Date('2026-12-19T00:00:00Z'),
      expiresAt,
      provider: providerName,
      plan: { id: 'p', tier },
    });
    const future = () => new Date(Date.now() + 864e5);

    it('Profissional do teste: trial true, sem expor o provedor', async () => {
      prisma.subscription.findUnique.mockResolvedValue(sub('trial', 'PRO', future()));
      prisma.payment.findMany.mockResolvedValue([]);

      const { subscription } = await service.getMySubscription('user-1');

      expect(subscription).toMatchObject({ trial: true, expired: false, plan: { tier: 'PRO' } });
      expect(subscription).not.toHaveProperty('provider');
      expect(prisma.subscription.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'user-1' } }),
      );
    });

    it('teste já rebaixado ao FREE e plano pago (inclusive linha antiga) não são teste', async () => {
      prisma.payment.findMany.mockResolvedValue([]);
      prisma.subscription.findUnique.mockResolvedValueOnce(sub('trial', 'FREE', null));
      prisma.subscription.findUnique.mockResolvedValueOnce(sub('stripe', 'PRO', future()));

      expect((await service.getMySubscription('user-1')).subscription).toMatchObject({
        trial: false,
      });
      expect((await service.getMySubscription('user-1')).subscription).toMatchObject({
        trial: false,
      });
    });

    it('sem assinatura: subscription null', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);
      prisma.payment.findMany.mockResolvedValue([]);

      await expect(service.getMySubscription('user-1')).resolves.toEqual({
        subscription: null,
        payments: [],
      });
    });
  });

  describe('listPlans', () => {
    it('entrega recomendado, economia do anual e nº de grupos já calculados', async () => {
      const plan = (tier: string, billingCycle: string, priceInCents: number) => ({
        tier,
        billingCycle,
        priceInCents,
        maxSocialConnections: 3,
      });
      prisma.plan.findMany.mockResolvedValue([
        plan('PRO', 'MONTHLY', 4321),
        plan('PRO', 'YEARLY', 43210),
        plan('GRUPOS_PLUS', 'MONTHLY', 6990),
        plan('BUSINESS', 'YEARLY', 100),
      ]);

      const listed = await service.listPlans();

      expect(listed.map((p) => [p.recommended, p.yearlySavingsPercent, p.activeGroups])).toEqual([
        [true, null, null],
        [true, 16, null],
        [false, null, 3],
        [false, null, null],
      ]);
      expect(listed[0]).not.toHaveProperty('maxSocialConnections');
    });

    it('seleciona os limites e canais do plano, pelo cache global de 5 minutos', async () => {
      prisma.plan.findMany.mockResolvedValue([]);

      await service.listPlans();

      expect(prisma.plan.findMany.mock.calls[0][0].select).toMatchObject({
        automaticModeEnabled: true,
        maxAiGenerationsPerMonth: true,
        enabledPlatforms: true,
      });
      expect(cacheMock.remember).toHaveBeenCalledWith(
        'cache:plans:active',
        300,
        expect.any(Function),
      );
    });
  });

  describe('handleWebhook', () => {
    // O fluxo completo (efeitos, idempotência, valor/moeda, estorno) está em payments.webhook.spec.ts.
    it('assinatura inválida: nenhum WebhookEvent nem leitura de Payment', async () => {
      provider.parseNotification.mockRejectedValue(new UnauthorizedException());

      await expect(service.handleWebhook({ headers: {}, query: {} })).rejects.toThrow(
        UnauthorizedException,
      );
      expect(prisma.webhookEvent.upsert).not.toHaveBeenCalled();
      expect(prisma.payment.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('createCheckout', () => {
    const PLAN_ID = 'plan-1';

    beforeEach(() => {
      prisma.plan.findUnique.mockResolvedValue({ id: PLAN_ID, isActive: true, name: 'Pro' });
      prisma.planPrice.findUnique.mockResolvedValue({ amountMinor: 10000 });
      referrals.referralDiscountFor.mockImplementation(
        async (_u: string, plan: { priceInCents: number }) => ({
          discountCents: 0,
          finalCents: plan.priceInCents,
        }),
      );
      provider.createCheckout.mockResolvedValue({ checkoutUrl: 'https://mp.example/x' });
    });

    it('cobra o PlanPrice em BRL, grava o Payment e devolve o Payment.id e o prazo', async () => {
      const result = await service.createCheckout('user-1', PLAN_ID, '203.0.113.7');

      const { data } = prisma.payment.create.mock.calls[0][0];
      expect(data).toMatchObject({
        userId: 'user-1',
        provider: 'mercadopago',
        currency: 'brl',
        amountInMinor: 10000,
        amount: 100,
        planId: PLAN_ID,
        status: 'PENDING',
        ipAddress: '203.0.113.7',
      });
      expect(data.externalReference).toBe(`pending:${data.id}`);
      expect(prisma.planPrice.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { planId_currency: { planId: PLAN_ID, currency: 'brl' } },
        }),
      );
      expect(provider.createCheckout).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentId: data.id,
          amountInMinor: 10000,
          currency: 'brl',
          payerEmail: 'user@example.com',
          expiresAt: data.expiresAt,
          pendingUrl: 'http://localhost:3000/settings/billing?status=pending',
        }),
      );
      expect(result).toEqual({
        checkoutUrl: 'https://mp.example/x',
        transactionId: data.id,
        expiresAt: data.expiresAt,
      });
    });

    it('desconto de indicação incide sobre o PlanPrice', async () => {
      referrals.referralDiscountFor.mockResolvedValue({ discountCents: 1000, finalCents: 9000 });

      await service.createCheckout('user-1', PLAN_ID);

      expect(referrals.referralDiscountFor).toHaveBeenCalledWith('user-1', {
        priceInCents: 10000,
      });
      expect(prisma.payment.create.mock.calls[0][0].data.amountInMinor).toBe(9000);
    });

    it('plano sem PlanPrice em BRL: 400 sem Payment nem cobrança', async () => {
      prisma.planPrice.findUnique.mockResolvedValue(null);

      await expect(service.createCheckout('user-1', PLAN_ID)).rejects.toThrow(BadRequestException);
      expect(prisma.payment.create).not.toHaveBeenCalled();
      expect(provider.createCheckout).not.toHaveBeenCalled();
    });

    it('um id de transação por checkout; sem IP grava null', async () => {
      const a = await service.createCheckout('user-1', PLAN_ID);
      const b = await service.createCheckout('user-1', PLAN_ID);

      expect(a.transactionId).not.toBe(b.transactionId);
      expect(prisma.payment.create.mock.calls[0][0].data.ipAddress).toBeNull();
    });

    it('se o provedor recusa o checkout, o Payment vira FAILED e o erro sobe', async () => {
      provider.createCheckout.mockRejectedValue(new Error('provedor fora do ar'));

      await expect(service.createCheckout('user-1', PLAN_ID)).rejects.toThrow(
        'provedor fora do ar',
      );

      const { data } = prisma.payment.create.mock.calls[0][0];
      expect(prisma.payment.update).toHaveBeenCalledWith({
        where: { id: data.id },
        data: { status: 'FAILED' },
      });
    });

    it('plano inexistente ou inativo não cria Payment', async () => {
      prisma.plan.findUnique.mockResolvedValue(null);

      await expect(service.createCheckout('user-1', PLAN_ID)).rejects.toThrow();
      expect(prisma.payment.create).not.toHaveBeenCalled();
    });
  });

  describe('histórico de pagamentos', () => {
    it('lista só os pagamentos do usuário, sem IP nem referência externa', async () => {
      prisma.payment.findMany.mockResolvedValue([]);

      await service.getMyPaymentHistory('user-1');

      const arg = prisma.payment.findMany.mock.calls[0][0];
      expect(arg.where).toEqual({ userId: 'user-1' });
      expect(arg.select).toMatchObject({
        id: true,
        currency: true,
        amountInMinor: true,
        status: true,
        expiresAt: true,
      });
      expect(arg.select).not.toHaveProperty('ipAddress');
      expect(arg.select).not.toHaveProperty('externalReference');
    });
  });
});
