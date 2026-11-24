import {
  BadRequestException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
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
  webhookEvent: { findUnique: jest.Mock; create: jest.Mock; upsert: jest.Mock };
  plan: { findUnique: jest.Mock; findMany: jest.Mock };
  planPrice: { findUnique: jest.Mock };
  subscription: { upsert: jest.Mock; findUnique: jest.Mock };
  payment: {
    upsert: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    findUnique: jest.Mock;
    findMany: jest.Mock;
  };
  user: { findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
}

describe('PaymentsService', () => {
  let service: PaymentsService;
  let prisma: PrismaMock;
  let fetchMock: jest.Mock;
  let configValues: Record<string, unknown>;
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
      webhookEvent: { findUnique: jest.fn(), create: jest.fn(), upsert: jest.fn() },
      plan: { findUnique: jest.fn(), findMany: jest.fn() },
      planPrice: { findUnique: jest.fn() },
      subscription: { upsert: jest.fn(), findUnique: jest.fn() },
      payment: {
        upsert: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
      },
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

    const config: Record<string, unknown> = {
      MERCADOPAGO_WEBHOOK_SECRET: SECRET,
      MERCADOPAGO_ACCESS_TOKEN: ACCESS_TOKEN,
      STRIPE_ENABLED_CURRENCIES: ['brl', 'usd', 'eur', 'jpy'],
      STRIPE_CHECKOUT_TTL_MINUTES: 30,
    };
    configValues = config;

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

    it('seleciona enabledPlatforms para o catálogo mostrar os canais de cada plano (#307, Fase 2)', async () => {
      prisma.plan.findMany.mockResolvedValue([]);
      await service.listPlans();
      const { select } = prisma.plan.findMany.mock.calls[0][0];
      expect(select).toMatchObject({ enabledPlatforms: true });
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
    // O fluxo completo (efeitos, idempotência, valor/moeda, estorno) está em payments.stripe-webhook.spec.ts.
    it('assinatura inválida (provider lança 401): nenhuma leitura de banco nem WebhookEvent', async () => {
      stripeProvider.parseWebhookEvent.mockRejectedValue(new UnauthorizedException());

      await expect(service.handleStripeWebhook(Buffer.from('{}'), 'sig')).rejects.toThrow(
        UnauthorizedException,
      );
      expect(prisma.webhookEvent.upsert).not.toHaveBeenCalled();
      expect(prisma.payment.findUnique).not.toHaveBeenCalled();
    });

    it('IGNORED comum responde 200 sem tocar no banco', async () => {
      stripeProvider.parseWebhookEvent.mockResolvedValue({
        externalEventId: 'evt_x',
        eventType: 'customer.created',
        status: 'IGNORED',
      });

      const result = await service.handleStripeWebhook(Buffer.from('{}'), 'sig');

      expect(result).toEqual({ received: true, duplicate: false });
      expect(prisma.webhookEvent.upsert).not.toHaveBeenCalled();
    });
  });

  describe('createCheckout', () => {
    const PLAN_ID = 'plan-1';
    const referralsOf = (svc: PaymentsService) =>
      svc['referrals'] as unknown as { referralDiscountFor: jest.Mock };

    beforeEach(() => {
      prisma.plan.findUnique.mockResolvedValue({
        id: PLAN_ID,
        isActive: true,
        name: 'Pro',
        priceInCents: 10000,
      });
      // Desconto real do ReferralsService: percentual sobre o preço informado (sem indicação = preço cheio).
      referralsOf(service).referralDiscountFor.mockImplementation(
        async (_u: string, plan: { priceInCents: number }) => ({
          discountCents: 0,
          finalCents: plan.priceInCents,
        }),
      );
      prisma.planPrice.findUnique.mockImplementation(
        async ({ where }: { where: { planId_currency: { currency: string } } }) => {
          const prices: Record<string, number> = { brl: 10000, usd: 1990, eur: 1890, jpy: 3000 };
          const amountMinor = prices[where.planId_currency.currency];
          return amountMinor ? { amountMinor } : null;
        },
      );
      stripeProvider.createCheckout.mockResolvedValue({
        checkoutUrl: 'https://checkout.stripe.com/x',
      });
    });

    it('Stripe sem currency: 400 sem chamar nenhum provider', async () => {
      await expect(service.createCheckout('user-1', PLAN_ID, 'stripe')).rejects.toThrow('currency');
      expect(stripeProvider.createCheckout).not.toHaveBeenCalled();
    });

    it('Stripe em dólar: cobra PlanPrice (1990), grava currency/amountInMinor/planId e devolve o Payment.id', async () => {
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
        currency: 'usd',
        amountInMinor: 1990,
        amount: 19.9,
        planId: PLAN_ID,
        status: 'PENDING',
        ipAddress: '203.0.113.7',
      });
      expect(data.externalReference).toBe(`pending:${data.id}`);
      expect(stripeProvider.createCheckout).toHaveBeenCalledWith(
        expect.objectContaining({
          currency: 'usd',
          amount: 1990,
          paymentId: data.id,
          userId: 'user-1',
          planId: PLAN_ID,
          externalReference: `user-1:${PLAN_ID}:${data.id}`,
        }),
      );
      expect(result).toEqual({
        checkoutUrl: 'https://checkout.stripe.com/x',
        transactionId: data.id,
      });
    });

    it('Stripe: manda o lookup_key do catálogo derivado de tier e ciclo do plano', async () => {
      prisma.plan.findUnique.mockResolvedValue({
        id: PLAN_ID,
        isActive: true,
        name: 'Profissional',
        priceInCents: 49900,
        tier: 'PRO',
        billingCycle: 'YEARLY',
      });

      await service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd');

      expect(stripeProvider.createCheckout).toHaveBeenCalledWith(
        expect.objectContaining({ priceLookupKey: 'sil_pro_yearly' }),
      );
    });

    it('Stripe: plano sem tier conhecido não manda lookup_key (comportamento antigo)', async () => {
      await service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd');

      expect(stripeProvider.createCheckout.mock.calls[0][0]).not.toHaveProperty('priceLookupKey');
    });

    it('aceita a moeda em qualquer caixa e grava minúscula', async () => {
      await service.createCheckout('user-1', PLAN_ID, 'stripe', 'EUR');

      expect(prisma.payment.create.mock.calls[0][0].data).toMatchObject({
        currency: 'eur',
        amountInMinor: 1890,
      });
    });

    it('moeda sem casas decimais: JPY 3000 vai como 3000 e grava amount 3000 (sem dividir por 100)', async () => {
      await service.createCheckout('user-1', PLAN_ID, 'stripe', 'jpy');

      expect(prisma.payment.create.mock.calls[0][0].data).toMatchObject({
        currency: 'jpy',
        amountInMinor: 3000,
        amount: 3000,
      });
      expect(stripeProvider.createCheckout).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 3000, currency: 'jpy' }),
      );
    });

    it('moeda desabilitada: 400 sem Payment nem chamada à Stripe', async () => {
      configValues.STRIPE_ENABLED_CURRENCIES = ['brl'];

      await expect(service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd')).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.payment.create).not.toHaveBeenCalled();
      expect(stripeProvider.createCheckout).not.toHaveBeenCalled();
    });

    it('moeda habilitada mas sem PlanPrice no plano: 400 sem Payment nem chamada à Stripe', async () => {
      configValues.STRIPE_ENABLED_CURRENCIES = ['brl', 'usd', 'chf'];

      await expect(service.createCheckout('user-1', PLAN_ID, 'stripe', 'chf')).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.payment.create).not.toHaveBeenCalled();
      expect(stripeProvider.createCheckout).not.toHaveBeenCalled();
    });

    it('desconto de indicação incide sobre o preço da moeda, não sobre o BRL', async () => {
      referralsOf(service).referralDiscountFor.mockResolvedValue({
        discountCents: 199,
        finalCents: 1791,
      });

      await service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd');

      expect(referralsOf(service).referralDiscountFor).toHaveBeenCalledWith('user-1', {
        priceInCents: 1990,
      });
      expect(prisma.payment.create.mock.calls[0][0].data.amountInMinor).toBe(1791);
    });

    describe('prazo do checkout', () => {
      beforeEach(() => jest.useFakeTimers().setSystemTime(new Date('2026-11-10T12:00:00Z')));
      afterEach(() => jest.useRealTimers());

      it('Payment.expiresAt é o mesmo expires_at enviado à Stripe (TTL de 30 min + 1 min de folga)', async () => {
        await service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd');

        const { data } = prisma.payment.create.mock.calls[0][0];
        const sent = stripeProvider.createCheckout.mock.calls[0][0].expiresAt as Date;
        expect(data.expiresAt).toEqual(new Date('2026-11-10T12:31:00Z'));
        expect(sent).toEqual(data.expiresAt);
      });

      it('TTL configurado de 24 h respeita o teto da Stripe (nunca passa de 24 h)', async () => {
        configValues.STRIPE_CHECKOUT_TTL_MINUTES = 1440;

        await service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd');

        const { data } = prisma.payment.create.mock.calls[0][0];
        expect(data.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
      });
    });

    describe('Mercado Pago', () => {
      beforeEach(() => {
        jest.spyOn(service['providerRegistry'], 'resolve').mockReturnValue({
          name: 'mercadopago',
          createCheckout: jest.fn().mockResolvedValue({ checkoutUrl: 'https://mp/x' }),
          parseWebhookEvent: jest.fn(),
        });
      });

      it('continua só em BRL (a moeda do cliente é ignorada), sem PlanPrice e sem prazo', async () => {
        await service.createCheckout('user-1', PLAN_ID, 'mercadopago', 'usd');

        expect(prisma.planPrice.findUnique).not.toHaveBeenCalled();
        expect(prisma.payment.create.mock.calls[0][0].data).toMatchObject({
          provider: 'mercadopago',
          currency: 'brl',
          amountInMinor: 10000,
          amount: 100,
          expiresAt: null,
        });
      });
    });

    it('um id de transação por checkout (duas chamadas, dois ids)', async () => {
      const a = await service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd');
      const b = await service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd');
      expect(a.transactionId).not.toBe(b.transactionId);
    });

    it('sem IP disponível grava ipAddress null (nunca inventa um)', async () => {
      await service.createCheckout('user-1', PLAN_ID, 'stripe', 'usd');
      expect(prisma.payment.create.mock.calls[0][0].data.ipAddress).toBeNull();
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

  describe('histórico de pagamentos', () => {
    it('lista só os pagamentos do usuário (where: { userId }) com id, moeda, valor exato e prazo', async () => {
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
