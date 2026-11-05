import { createHmac } from 'node:crypto';
import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PaymentsService } from './payments.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ReferralsService } from '../referrals/referrals.service';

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
  subscription: { upsert: jest.Mock };
  payment: { upsert: jest.Mock };
  auditLog: { create: jest.Mock };
}

describe('PaymentsService', () => {
  let service: PaymentsService;
  let prisma: PrismaMock;
  let fetchMock: jest.Mock;

  beforeEach(async () => {
    prisma = {
      webhookEvent: { findUnique: jest.fn(), create: jest.fn() },
      plan: { findUnique: jest.fn(), findMany: jest.fn() },
      subscription: { upsert: jest.fn() },
      payment: { upsert: jest.fn() },
      auditLog: { create: jest.fn() },
    };

    const config: Record<string, string> = {
      MERCADOPAGO_WEBHOOK_SECRET: SECRET,
      MERCADOPAGO_ACCESS_TOKEN: ACCESS_TOKEN,
    };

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
        { provide: ConfigService, useValue: { get: jest.fn((key: string) => config[key]) } },
      ],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    prisma.webhookEvent.create.mockResolvedValue({});
    prisma.payment.upsert.mockResolvedValue({ id: 'pay-1' });
  });

  describe('listPlans', () => {
    it('seleciona automaticModeEnabled e maxAiGenerationsPerMonth', async () => {
      prisma.plan.findMany.mockResolvedValue([]);
      await service.listPlans();
      const { select } = prisma.plan.findMany.mock.calls[0][0];
      expect(select).toMatchObject({ automaticModeEnabled: true, maxAiGenerationsPerMonth: true });
    });
  });

  describe('handleMercadoPagoWebhook', () => {
    it('recusa quando o segredo do webhook não está configurado, sem sequer checar a assinatura', async () => {
      const config: Record<string, string | undefined> = {
        MERCADOPAGO_WEBHOOK_SECRET: undefined,
      };
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          PaymentsService,
          { provide: PrismaService, useValue: prisma },
          {
            provide: ReferralsService,
            useValue: { referralDiscountFor: jest.fn(), recordConversion: jest.fn() },
          },
          {
            provide: ReferralsService,
            useValue: {
              referralDiscountFor: jest.fn(),
              recordConversion: jest.fn(),
            },
          },
          { provide: ConfigService, useValue: { get: jest.fn((key: string) => config[key]) } },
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
          xSignature: 'ts=1700000000,v1=' + 'a'.repeat(64),
          xRequestId: 'req-1',
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.webhookEvent.findUnique).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('é idempotente: uma notificação já processada não é reprocessada nem refaz a consulta ao Mercado Pago', async () => {
      const xSignature = buildSignature('payment-1', 'req-1', SECRET);
      prisma.webhookEvent.findUnique.mockResolvedValue({ id: 'existing-event' });

      const result = await service.handleMercadoPagoWebhook({
        dataId: 'payment-1',
        xSignature,
        xRequestId: 'req-1',
      });

      expect(result).toEqual({ received: true, duplicate: true });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it('nunca confia no corpo do webhook: sempre confirma o status real consultando a API do Mercado Pago', async () => {
      const xSignature = buildSignature('payment-1', 'req-1', SECRET);
      prisma.webhookEvent.findUnique.mockResolvedValue(null);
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

      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.mercadopago.com/v1/payments/payment-1',
        expect.objectContaining({
          headers: { Authorization: `Bearer ${ACCESS_TOKEN}` },
        }),
      );
      // status "pending" na API real -> nunca ativa a assinatura, mesmo que o
      // corpo do webhook (nunca inspecionado aqui) sugerisse outra coisa.
      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(prisma.webhookEvent.create).toHaveBeenCalled();
    });

    it('ativa a assinatura quando a API do Mercado Pago confirma o pagamento como aprovado', async () => {
      const xSignature = buildSignature('payment-1', 'req-1', SECRET);
      prisma.webhookEvent.findUnique.mockResolvedValue(null);
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 999,
          status: 'approved',
          transaction_amount: 49.9,
          external_reference: 'user-1:plan-1',
        }),
      });
      prisma.plan.findUnique.mockResolvedValue({ id: 'plan-1', billingCycle: 'MONTHLY' });

      const result = await service.handleMercadoPagoWebhook({
        dataId: 'payment-1',
        xSignature,
        xRequestId: 'req-1',
      });

      expect(prisma.subscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1' },
          update: expect.objectContaining({ status: 'ACTIVE', planId: 'plan-1' }),
        }),
      );
      expect(prisma.payment.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { externalReference: '999' },
        }),
      );
      expect(result).toEqual({ received: true, duplicate: false });
    });

    it('não ativa nada quando external_reference está ausente ou malformado', async () => {
      const xSignature = buildSignature('payment-1', 'req-1', SECRET);
      prisma.webhookEvent.findUnique.mockResolvedValue(null);
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 999,
          status: 'approved',
          transaction_amount: 49.9,
          external_reference: null,
        }),
      });

      await service.handleMercadoPagoWebhook({
        dataId: 'payment-1',
        xSignature,
        xRequestId: 'req-1',
      });

      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
    });
  });
});
