import { createHmac } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PaymentsService } from './payments.service';
import { CacheService } from '../shared/redis/cache.service';
import { MercadoPagoProvider } from './providers/mercadopago.provider';

// DEFEITO CONHECIDO (issue [qa] payments: pagamento aprovado sem plano casado e descartado em silencio).
// Ao corrigir, troque `it.failing` por `it`.
describe('PaymentsService webhook com pagamento aprovado sem plano correspondente (QA)', () => {
  it.failing(
    'nao some em silencio: nao marca como processado ou deixa auditoria/registro',
    async () => {
      const secret = 's';
      const ts = String(Math.floor(Date.now() / 1000));
      const hash = createHmac('sha256', secret)
        .update(`id:99;request-id:r1;ts:${ts};`)
        .digest('hex');
      const prisma = {
        webhookEvent: {
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({}),
        },
        plan: { findUnique: jest.fn().mockResolvedValue(null) },
        subscription: { upsert: jest.fn() },
        payment: { upsert: jest.fn() },
        auditLog: { create: jest.fn() },
      };
      const cfg: Record<string, string> = {
        MERCADOPAGO_WEBHOOK_SECRET: secret,
        MERCADOPAGO_ACCESS_TOKEN: 't',
      };
      const configService = { get: (k: string) => cfg[k] } as unknown as ConfigService;
      const mod = await Test.createTestingModule({
        providers: [
          PaymentsService,
          { provide: PrismaService, useValue: prisma },
          { provide: ConfigService, useValue: configService },
          { provide: MercadoPagoProvider, useValue: new MercadoPagoProvider(configService) },
          {
            provide: CacheService,
            useValue: {
              remember: (_k: string, _t: number, load: () => unknown) => load(),
              invalidate: jest.fn(),
            },
          },
        ],
      }).compile();
      const original = global.fetch;
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 99,
          status: 'approved',
          transaction_amount: 50,
          external_reference: 'user-1:plano-que-nao-existe',
        }),
      }) as unknown as typeof fetch;

      try {
        await mod.get(PaymentsService).handleMercadoPagoWebhook({
          dataId: '99',
          xSignature: `ts=${ts},v1=${hash}`,
          xRequestId: 'r1',
        });
      } finally {
        global.fetch = original;
      }

      const silentlyLost =
        prisma.webhookEvent.create.mock.calls.length > 0 &&
        prisma.auditLog.create.mock.calls.length === 0 &&
        prisma.payment.upsert.mock.calls.length === 0;
      expect(silentlyLost).toBe(false);
    },
  );
});
