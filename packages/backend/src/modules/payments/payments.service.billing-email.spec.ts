import { createHmac } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PaymentsService } from './payments.service';
import { MercadoPagoProvider } from './providers/mercadopago.provider';
import { PaymentProviderRegistry } from './payment-provider.registry';
import { PaymentProvider } from './interfaces/payment-provider.interface';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ReferralsService } from '../referrals/referrals.service';
import { MailService } from '../shared/mail/mail.service';

const SECRET = 'webhook-secret';
const ACCESS_TOKEN = 'mp-access-token';

function buildSignature(dataId: string, xRequestId: string, secret: string, ts = '1700000000') {
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const hash = createHmac('sha256', secret).update(manifest).digest('hex');
  return `ts=${ts},v1=${hash}`;
}

interface PrismaMock {
  webhookEvent: { findUnique: jest.Mock; create: jest.Mock };
  plan: { findUnique: jest.Mock; findMany: jest.Mock };
  subscription: { upsert: jest.Mock; findUnique: jest.Mock };
  payment: { upsert: jest.Mock };
  user: { findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
}

/**
 * Cenários de #313 ("webhook approved processado uma vez -> 1 recibo", "pagamento recusado
 * avisa sem dado de cartão", "mudança de plano distinta de 1a assinatura/renovação",
 * "valores/plano/data sempre do servidor"). Ver openspec/changes/add-billing-transactional-
 * emails/specs/billing-emails/spec.md.
 */
describe('PaymentsService — e-mails de cobrança', () => {
  let service: PaymentsService;
  let prisma: PrismaMock;
  let fetchMock: jest.Mock;
  let mailService: {
    sendPaymentApprovedEmail: jest.Mock;
    sendPaymentFailedEmail: jest.Mock;
    sendPlanChangedEmail: jest.Mock;
    sendSubscriptionExpiringEmail: jest.Mock;
    sendSubscriptionExpiredEmail: jest.Mock;
  };
  let stripeProvider: { createCheckout: jest.Mock; parseWebhookEvent: jest.Mock; name: 'stripe' };

  beforeEach(async () => {
    prisma = {
      webhookEvent: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
      },
      plan: { findUnique: jest.fn(), findMany: jest.fn() },
      subscription: { upsert: jest.fn(), findUnique: jest.fn().mockResolvedValue(null) },
      payment: { upsert: jest.fn().mockResolvedValue({ id: 'pay-1' }) },
      user: { findUnique: jest.fn().mockResolvedValue({ email: 'user@example.com' }) },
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
          useValue: { referralDiscountFor: jest.fn(), recordConversion: jest.fn() },
        },
        { provide: ConfigService, useValue: configService },
        { provide: MercadoPagoProvider, useValue: mercadoPagoProvider },
        { provide: PaymentProviderRegistry, useValue: providerRegistry },
        { provide: MailService, useValue: mailService },
      ],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  describe('billing.payment-approved', () => {
    it('Mercado Pago: pagamento aprovado chama sendPaymentApprovedEmail com valor/plano/data do servidor', async () => {
      const xSignature = buildSignature('payment-1', 'req-1', SECRET);
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 999,
          status: 'approved',
          // Mesmo que o corpo "tentasse" trazer outro valor, só o que a API realmente
          // retorna em transaction_amount é usado — simulado aqui como o próprio valor
          // confiável (não há outro corpo de webhook inspecionado neste fluxo).
          transaction_amount: 49.9,
          external_reference: 'user-1:plan-1',
        }),
      });
      prisma.plan.findUnique.mockResolvedValue({
        id: 'plan-1',
        name: 'Pro',
        billingCycle: 'MONTHLY',
      });

      await service.handleMercadoPagoWebhook({
        dataId: 'payment-1',
        xSignature,
        xRequestId: 'req-1',
      });

      expect(mailService.sendPaymentApprovedEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'user@example.com',
          userId: 'user-1',
          paymentId: 'pay-1',
          amount: 49.9,
          planName: 'Pro',
          billingCycle: 'MONTHLY',
          provider: 'mercadopago',
        }),
      );
      expect(mailService.sendPlanChangedEmail).not.toHaveBeenCalled();
    });

    it('Stripe: evento CONFIRMED chama sendPaymentApprovedEmail com valor/plano/data do servidor', async () => {
      stripeProvider.parseWebhookEvent.mockResolvedValue({
        externalEventId: 'evt_1',
        externalReference: 'user-1:plan-1',
        paymentExternalReference: 'cs_test_1',
        amount: 99.9,
        status: 'CONFIRMED',
      });
      prisma.plan.findUnique.mockResolvedValue({
        id: 'plan-1',
        name: 'Pro',
        billingCycle: 'YEARLY',
      });

      await service.handleStripeWebhook(Buffer.from('{}'), 'sig');

      expect(mailService.sendPaymentApprovedEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'user@example.com',
          userId: 'user-1',
          paymentId: 'pay-1',
          amount: 99.9,
          planName: 'Pro',
          billingCycle: 'YEARLY',
          provider: 'stripe',
        }),
      );
    });

    it('reenvio do mesmo webhook (WebhookEvent já gravado) não chama o método de novo', async () => {
      const xSignature = buildSignature('payment-1', 'req-1', SECRET);
      prisma.webhookEvent.findUnique.mockResolvedValue({ id: 'existing-event' });

      await service.handleMercadoPagoWebhook({
        dataId: 'payment-1',
        xSignature,
        xRequestId: 'req-1',
      });

      expect(mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('billing.plan-changed', () => {
    it('upgrade (planId anterior != novo) chama sendPlanChangedEmail com os dois nomes de plano', async () => {
      const xSignature = buildSignature('payment-1', 'req-1', SECRET);
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 999,
          status: 'approved',
          transaction_amount: 99.9,
          external_reference: 'user-1:plan-b',
        }),
      });
      prisma.subscription.findUnique.mockResolvedValue({ planId: 'plan-a' });
      prisma.plan.findUnique.mockImplementation(({ where: { id } }: { where: { id: string } }) =>
        Promise.resolve(
          id === 'plan-b'
            ? { id: 'plan-b', name: 'Premium', billingCycle: 'MONTHLY' }
            : { id: 'plan-a', name: 'Básico', billingCycle: 'MONTHLY' },
        ),
      );

      await service.handleMercadoPagoWebhook({
        dataId: 'payment-1',
        xSignature,
        xRequestId: 'req-1',
      });

      expect(mailService.sendPlanChangedEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          paymentId: 'pay-1',
          oldPlanId: 'plan-a',
          oldPlanName: 'Básico',
          newPlanId: 'plan-b',
          newPlanName: 'Premium',
        }),
      );
      expect(mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
    });

    it('primeira assinatura (sem Subscription prévia) NÃO dispara plan-changed, só payment-approved', async () => {
      const xSignature = buildSignature('payment-1', 'req-1', SECRET);
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 999,
          status: 'approved',
          transaction_amount: 49.9,
          external_reference: 'user-1:plan-b',
        }),
      });
      prisma.subscription.findUnique.mockResolvedValue(null);
      prisma.plan.findUnique.mockResolvedValue({
        id: 'plan-b',
        name: 'Premium',
        billingCycle: 'MONTHLY',
      });

      await service.handleMercadoPagoWebhook({
        dataId: 'payment-1',
        xSignature,
        xRequestId: 'req-1',
      });

      expect(mailService.sendPlanChangedEmail).not.toHaveBeenCalled();
      expect(mailService.sendPaymentApprovedEmail).toHaveBeenCalled();
    });

    it('renovação do mesmo plano (planId igual) NÃO dispara plan-changed, só payment-approved', async () => {
      const xSignature = buildSignature('payment-1', 'req-1', SECRET);
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 999,
          status: 'approved',
          transaction_amount: 49.9,
          external_reference: 'user-1:plan-a',
        }),
      });
      prisma.subscription.findUnique.mockResolvedValue({ planId: 'plan-a' });
      prisma.plan.findUnique.mockResolvedValue({
        id: 'plan-a',
        name: 'Básico',
        billingCycle: 'MONTHLY',
      });

      await service.handleMercadoPagoWebhook({
        dataId: 'payment-1',
        xSignature,
        xRequestId: 'req-1',
      });

      expect(mailService.sendPlanChangedEmail).not.toHaveBeenCalled();
      expect(mailService.sendPaymentApprovedEmail).toHaveBeenCalled();
    });
  });

  describe('billing.payment-failed (só Mercado Pago)', () => {
    it('status "rejected" chama sendPaymentFailedEmail sem nenhum campo de cartão', async () => {
      const xSignature = buildSignature('payment-1', 'req-1', SECRET);
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 999,
          status: 'rejected',
          transaction_amount: 49.9,
          external_reference: 'user-1:plan-1',
        }),
      });

      await service.handleMercadoPagoWebhook({
        dataId: 'payment-1',
        xSignature,
        xRequestId: 'req-1',
      });

      expect(mailService.sendPaymentFailedEmail).toHaveBeenCalledWith({
        to: 'user@example.com',
        userId: 'user-1',
        mercadoPagoPaymentId: '999',
        status: 'rejected',
      });
      const arg = mailService.sendPaymentFailedEmail.mock.calls[0][0];
      for (const forbidden of ['card', 'cardNumber', 'cvv', 'bin', 'lastFourDigits']) {
        expect(arg).not.toHaveProperty(forbidden);
      }
      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it('status "cancelled" chama o mesmo método com status "cancelled"', async () => {
      const xSignature = buildSignature('payment-1', 'req-1', SECRET);
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 999,
          status: 'cancelled',
          transaction_amount: 49.9,
          external_reference: 'user-1:plan-1',
        }),
      });

      await service.handleMercadoPagoWebhook({
        dataId: 'payment-1',
        xSignature,
        xRequestId: 'req-1',
      });

      expect(mailService.sendPaymentFailedEmail).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'cancelled', mercadoPagoPaymentId: '999' }),
      );
    });

    it('Stripe IGNORED (checkout sem status de falha distinguível) NÃO chama sendPaymentFailedEmail', async () => {
      stripeProvider.parseWebhookEvent.mockResolvedValue({
        externalEventId: 'evt_1',
        externalReference: 'user-1:plan-1',
        paymentExternalReference: 'cs_test_1',
        amount: 0,
        status: 'IGNORED',
      });

      await service.handleStripeWebhook(Buffer.from('{}'), 'sig');

      expect(mailService.sendPaymentFailedEmail).not.toHaveBeenCalled();
    });

    it('pending não dispara nem payment-approved nem payment-failed', async () => {
      const xSignature = buildSignature('payment-1', 'req-1', SECRET);
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 999,
          status: 'pending',
          transaction_amount: 49.9,
          external_reference: 'user-1:plan-1',
        }),
      });

      await service.handleMercadoPagoWebhook({
        dataId: 'payment-1',
        xSignature,
        xRequestId: 'req-1',
      });

      expect(mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
      expect(mailService.sendPaymentFailedEmail).not.toHaveBeenCalled();
    });
  });
});
