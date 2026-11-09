import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PaymentsService } from './payments.service';
import { MercadoPagoProvider } from './providers/mercadopago.provider';
import { PaymentProviderRegistry } from './payment-provider.registry';
import { PaymentProvider } from './interfaces/payment-provider.interface';
import { MailService } from '../shared/mail/mail.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CacheService } from '../shared/redis/cache.service';
import { ReferralsService } from '../referrals/referrals.service';

// Passthrough: sem Redis nos testes, o cache sempre chama o loader.
const cacheMock = {
  remember: jest.fn((_key: string, _ttl: number, load: () => unknown) => load()),
  invalidate: jest.fn(),
};

const SECRET = 'webhook-secret';
const ACCESS_TOKEN = 'mp-access-token';

interface PrismaMock {
  webhookEvent: { findUnique: jest.Mock; create: jest.Mock };
  plan: { findUnique: jest.Mock; findMany: jest.Mock };
  subscription: { upsert: jest.Mock; findUnique: jest.Mock };
  payment: { upsert: jest.Mock; create: jest.Mock; update: jest.Mock };
  user: { findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
}

describe('PaymentsService', () => {
  let service: PaymentsService;
  let prisma: PrismaMock;
  let fetchMock: jest.Mock;
  let stripeProvider: { createCheckout: jest.Mock; parseWebhookEvent: jest.Mock; name: 'stripe' };
  let mailService: {
    sendPaymentApprovedEmail: jest.Mock;
    sendPaymentFailedEmail: jest.Mock;
    sendPlanChangedEmail: jest.Mock;
    sendSubscriptionExpiringEmail: jest.Mock;
    sendSubscriptionExpiredEmail: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      webhookEvent: { findUnique: jest.fn(), create: jest.fn() },
      plan: { findUnique: jest.fn(), findMany: jest.fn() },
      subscription: { upsert: jest.fn(), findUnique: jest.fn() },
      payment: { upsert: jest.fn(), create: jest.fn(), update: jest.fn() },
      user: { findUnique: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    mailService = {
      sendPaymentApprovedEmail: jest.fn(),
      sendPaymentFailedEmail: jest.fn(),
      sendPlanChangedEmail: jest.fn(),
      sendSubscriptionExpiringEmail: jest.fn(),
      sendSubscriptionExpiredEmail: jest.fn(),
    };

    const config: Record<string, string> = {
      MERCADOPAGO_WEBHOOK_SECRET: SECRET,
      MERCADOPAGO_ACCESS_TOKEN: ACCESS_TOKEN,
    };

    const configService = {
      get: jest.fn((key: string) => config[key]),
    } as unknown as ConfigService;
    const mercadoPagoProvider = new MercadoPagoProvider(configService);
    stripeProvider = { name: 'stripe', createCheckout: jest.fn(), parseWebhookEvent: jest.fn() };
    const providerRegistry = new PaymentProviderRegistry([
      mercadoPagoProvider,
      stripeProvider as unknown as PaymentProvider,
    ]);
    providerRegistry.onModuleInit();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: ReferralsService,
          useValue: {
            referralDiscountFor: jest.fn(),
            recordConversion: jest.fn(),
          },
        },
        { provide: PlanAccessService, useValue: { revokePaidPlan: jest.fn() } },
        { provide: ConfigService, useValue: configService },
        { provide: MercadoPagoProvider, useValue: mercadoPagoProvider },
        { provide: PaymentProviderRegistry, useValue: providerRegistry },
        { provide: MailService, useValue: mailService },
        { provide: CacheService, useValue: cacheMock },
      ],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    prisma.webhookEvent.create.mockResolvedValue({});
    prisma.payment.upsert.mockResolvedValue({ id: 'pay-1' });
    prisma.subscription.findUnique.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue({ email: 'user@example.com' });
  });

  describe('listPlans', () => {
    it('seleciona automaticModeEnabled e maxAiGenerationsPerMonth', async () => {
      prisma.plan.findMany.mockResolvedValue([]);
      await service.listPlans();
      const { select } = prisma.plan.findMany.mock.calls[0][0];
      expect(select).toMatchObject({ automaticModeEnabled: true, maxAiGenerationsPerMonth: true });
    });

    it('lista de planos passa pelo cache com chave global e TTL de 5 minutos', async () => {
      prisma.plan.findMany.mockResolvedValue([]);
      await service.listPlans();
      expect(cacheMock.remember).toHaveBeenCalledWith(
        'cache:plans:active',
        300,
        expect.any(Function),
      );
    });
  });

  describe('handleMercadoPagoWebhook', () => {
    it('recusa quando o segredo do webhook não está configurado, sem sequer checar a assinatura', async () => {
      const config: Record<string, string | undefined> = {
        MERCADOPAGO_WEBHOOK_SECRET: undefined,
      };
      const configServiceWithoutSecret = {
        get: jest.fn((key: string) => config[key]),
      } as unknown as ConfigService;
      const mercadoPagoProviderWithoutSecret = new MercadoPagoProvider(configServiceWithoutSecret);
      const registryWithoutSecret = new PaymentProviderRegistry([
        mercadoPagoProviderWithoutSecret,
        stripeProvider as unknown as PaymentProvider,
      ]);
      registryWithoutSecret.onModuleInit();
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          PaymentsService,
          { provide: PrismaService, useValue: prisma },
          {
            provide: ReferralsService,
            useValue: {
              referralDiscountFor: jest.fn(),
              recordConversion: jest.fn(),
            },
          },
          { provide: PlanAccessService, useValue: { revokePaidPlan: jest.fn() } },
          { provide: ConfigService, useValue: configServiceWithoutSecret },
          { provide: MercadoPagoProvider, useValue: mercadoPagoProviderWithoutSecret },
          { provide: PaymentProviderRegistry, useValue: registryWithoutSecret },
          { provide: MailService, useValue: mailService },
          { provide: CacheService, useValue: cacheMock },
        ],
      }).compile();
      const serviceWithoutSecret = module.get<PaymentsService>(PaymentsService);

      await expect(
        serviceWithoutSecret.handleMercadoPagoWebhook({
          dataId: 'payment-1',
          xSignature: 'ts=1,v1=whatever',
          xRequestId: 'req-1',
        }),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('rejeita uma assinatura inválida sem tocar no banco nem consultar o Mercado Pago', async () => {
      await expect(
        service.handleMercadoPagoWebhook({
          dataId: 'payment-1',
          xSignature: `ts=${Math.floor(Date.now() / 1000)},v1=` + 'a'.repeat(64),
          xRequestId: 'req-1',
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.webhookEvent.findUnique).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('handleStripeWebhook', () => {
    const rawBody = Buffer.from('{}');
    const confirmed = (overrides: Partial<Record<string, unknown>> = {}) => ({
      externalEventId: 'evt_1',
      externalReference: 'user-1:plan-1',
      paymentExternalReference: 'cs_test_1',
      amount: 99.9,
      status: 'CONFIRMED' as const,
      ...overrides,
    });

    it('WHEN o evento normalizado é CONFIRMED THEN grava Payment (provider "stripe") e ativa a Subscription', async () => {
      stripeProvider.parseWebhookEvent.mockResolvedValue(confirmed());
      prisma.webhookEvent.findUnique.mockResolvedValue(null);
      prisma.plan.findUnique.mockResolvedValue({ id: 'plan-1', billingCycle: 'MONTHLY' });

      const result = await service.handleStripeWebhook(rawBody, 'sig');

      expect(prisma.subscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1' },
          update: expect.objectContaining({ planId: 'plan-1', status: 'ACTIVE' }),
        }),
      );
      expect(prisma.payment.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { externalReference: 'cs_test_1' },
          create: expect.objectContaining({
            provider: 'stripe',
            externalReference: 'cs_test_1',
            amount: 99.9,
            status: 'CONFIRMED',
          }),
        }),
      );
      expect(prisma.webhookEvent.create).toHaveBeenCalledWith({
        data: {
          provider: 'stripe',
          externalEventId: 'evt_1',
          status: 'PROCESSED',
          processedAt: expect.any(Date),
        },
      });
      expect(result).toEqual({ received: true, duplicate: false });
    });

    it('WHEN o evento normalizado é IGNORED THEN não grava Payment nem WebhookEvent', async () => {
      stripeProvider.parseWebhookEvent.mockResolvedValue(confirmed({ status: 'IGNORED' }));

      const result = await service.handleStripeWebhook(rawBody, 'sig');

      expect(prisma.payment.upsert).not.toHaveBeenCalled();
      expect(prisma.webhookEvent.create).not.toHaveBeenCalled();
      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(result).toEqual({ received: true, duplicate: false });
    });

    it('WHEN o externalEventId já foi processado THEN responde duplicate sem segundo efeito', async () => {
      stripeProvider.parseWebhookEvent.mockResolvedValue(confirmed());
      prisma.webhookEvent.findUnique.mockResolvedValue({ id: 'existing' });

      const result = await service.handleStripeWebhook(rawBody, 'sig');

      expect(result).toEqual({ received: true, duplicate: true });
      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(prisma.payment.upsert).not.toHaveBeenCalled();
    });

    it('WHEN externalReference não segue "<userId>:<planId>" THEN não ativa nada, responde sucesso e audita', async () => {
      stripeProvider.parseWebhookEvent.mockResolvedValue(confirmed({ externalReference: null }));
      prisma.webhookEvent.findUnique.mockResolvedValue(null);

      const result = await service.handleStripeWebhook(rawBody, 'sig');

      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(result).toEqual({ received: true, duplicate: false });
      expect(prisma.auditLog.create).toHaveBeenCalled();
    });

    it('WHEN o plano referenciado não existe THEN não ativa nada, responde sucesso e audita', async () => {
      stripeProvider.parseWebhookEvent.mockResolvedValue(confirmed());
      prisma.webhookEvent.findUnique.mockResolvedValue(null);
      prisma.plan.findUnique.mockResolvedValue(null);

      const result = await service.handleStripeWebhook(rawBody, 'sig');

      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(result).toEqual({ received: true, duplicate: false });
      expect(prisma.auditLog.create).toHaveBeenCalled();
    });
  });

  describe('createCheckout com provider explícito', () => {
    const PLAN_ID = 'plan-1';

    beforeEach(() => {
      prisma.plan.findUnique.mockResolvedValue({
        id: PLAN_ID,
        isActive: true,
        name: 'Pro',
        priceInCents: 10000,
      });
      const referrals = service['referrals'] as unknown as { referralDiscountFor: jest.Mock };
      referrals.referralDiscountFor.mockResolvedValue({ discountCents: 0, finalCents: 10000 });
    });

    it('WHEN provider é "stripe" sem currency THEN rejeita com 400 sem chamar nenhum provider', async () => {
      await expect(service.createCheckout('user-1', PLAN_ID, 'stripe')).rejects.toThrow('currency');
      expect(stripeProvider.createCheckout).not.toHaveBeenCalled();
    });

    it('WHEN provider é "stripe" com currency THEN cria checkout via StripeProvider', async () => {
      stripeProvider.createCheckout.mockResolvedValue({
        checkoutUrl: 'https://checkout.stripe.com/x',
      });

      const result = await service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd');

      expect(stripeProvider.createCheckout).toHaveBeenCalledWith(
        expect.objectContaining({ currency: 'usd', amount: 10000 }),
      );
      expect(result).toEqual({
        checkoutUrl: 'https://checkout.stripe.com/x',
        transactionId: expect.any(String),
      });
    });

    describe('Payment PENDING, IP de origem e id da transação', () => {
      beforeEach(() => {
        stripeProvider.createCheckout.mockResolvedValue({
          checkoutUrl: 'https://checkout.stripe.com/x',
        });
      });

      it('grava Payment PENDING com o IP do checkout, valor cobrado e placeholder único', async () => {
        const result = await service.createCheckout(
          'user-1',
          PLAN_ID,
          'stripe',
          'usd',
          '203.0.113.7',
        );

        const { data } = prisma.payment.create.mock.calls[0][0];
        expect(data).toMatchObject({
          userId: 'user-1',
          provider: 'stripe',
          amount: 100,
          status: 'PENDING',
          ipAddress: '203.0.113.7',
        });
        expect(data.externalReference).toBe(`pending:${data.id}`);
        expect(result.transactionId).toBe(data.id);
      });

      it('sem IP disponível grava ipAddress null (nunca inventa um)', async () => {
        await service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd');
        expect(prisma.payment.create.mock.calls[0][0].data.ipAddress).toBeNull();
      });

      it('envia ao provedor o external_reference "<userId>:<planId>:<Payment.id>"', async () => {
        await service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd', '203.0.113.7');

        const { data } = prisma.payment.create.mock.calls[0][0];
        expect(stripeProvider.createCheckout).toHaveBeenCalledWith(
          expect.objectContaining({ externalReference: `user-1:${PLAN_ID}:${data.id}` }),
        );
      });

      it('um id de transação por checkout (duas chamadas, dois ids)', async () => {
        const a = await service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd');
        const b = await service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd');
        expect(a.transactionId).not.toBe(b.transactionId);
      });

      it('se o provedor recusa o checkout, o Payment vira FAILED e o erro sobe', async () => {
        stripeProvider.createCheckout.mockRejectedValue(new Error('provedor fora do ar'));

        await expect(service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd')).rejects.toThrow(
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
        await expect(service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd')).rejects.toThrow();
        expect(prisma.payment.create).not.toHaveBeenCalled();
      });
    });
  });
});
