import { ConfigService } from '@nestjs/config';
import { MailService } from '../../shared/mail/mail.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { BillingEmailSchedulerService } from './billing-email-scheduler.service';

const DAY_MS = 24 * 60 * 60_000;
const NOW = Date.parse('2026-06-15T12:00:00.000Z');
const WARNING_DAYS = 3;

function daysFromNow(days: number): Date {
  return new Date(NOW + days * DAY_MS);
}

describe('BillingEmailSchedulerService', () => {
  let prisma: { subscription: { findMany: jest.Mock } };
  let mailService: {
    sendSubscriptionExpiringEmail: jest.Mock;
    sendSubscriptionExpiredEmail: jest.Mock;
  };
  let config: ConfigService;
  let service: BillingEmailSchedulerService;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    prisma = { subscription: { findMany: jest.fn().mockResolvedValue([]) } };
    mailService = {
      sendSubscriptionExpiringEmail: jest.fn(),
      sendSubscriptionExpiredEmail: jest.fn(),
    };
    config = {
      get: jest.fn((key: string) =>
        key === 'BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS' ? WARNING_DAYS : undefined,
      ),
    } as unknown as ConfigService;
    service = new BillingEmailSchedulerService(
      prisma as unknown as PrismaService,
      config,
      mailService as unknown as MailService,
    );
  });

  afterEach(() => jest.useRealTimers());

  it('avisa apenas as assinaturas dentro da janela de aviso (BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS)', async () => {
    const expiringSoon = {
      userId: 'u-expiring',
      expiresAt: daysFromNow(2),
      plan: { name: 'Pro' },
      user: { email: 'expiring@example.com' },
    };
    // A 1ª chamada do Promise.all é a query de "vencendo em breve"; a 2ª, a de "já venceu".
    prisma.subscription.findMany.mockResolvedValueOnce([expiringSoon]).mockResolvedValueOnce([]);

    const result = await service.run();

    expect(mailService.sendSubscriptionExpiringEmail).toHaveBeenCalledWith({
      to: 'expiring@example.com',
      userId: 'u-expiring',
      planName: 'Pro',
      expiresAt: expiringSoon.expiresAt,
    });
    expect(mailService.sendSubscriptionExpiredEmail).not.toHaveBeenCalled();
    expect(result).toEqual({ expiring: 1, expired: 0 });
  });

  it('não avisa assinatura que vence fora da janela (muito no futuro)', async () => {
    prisma.subscription.findMany.mockResolvedValue([]);

    await service.run();

    const [expiringCall] = prisma.subscription.findMany.mock.calls;
    expect(expiringCall[0].where.expiresAt).toEqual({
      gte: daysFromNow(WARNING_DAYS - 1),
      lt: daysFromNow(WARNING_DAYS),
    });
    expect(mailService.sendSubscriptionExpiringEmail).not.toHaveBeenCalled();
  });

  it('avisa assinaturas que venceram nas últimas 24 horas', async () => {
    const expired = {
      userId: 'u-expired',
      expiresAt: daysFromNow(-0.5),
      plan: { name: 'Básico' },
      user: { email: 'expired@example.com' },
    };
    prisma.subscription.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([expired]);

    const result = await service.run();

    expect(mailService.sendSubscriptionExpiredEmail).toHaveBeenCalledWith({
      to: 'expired@example.com',
      userId: 'u-expired',
      planName: 'Básico',
      expiresAt: expired.expiresAt,
    });
    expect(result).toEqual({ expiring: 0, expired: 1 });
  });

  it('não avisa assinatura vencida há mais de 24 horas (fora da janela)', async () => {
    await service.run();

    const [, expiredCall] = prisma.subscription.findMany.mock.calls;
    expect(expiredCall[0].where.expiresAt).toEqual({
      lt: new Date(NOW),
      gte: daysFromNow(-1),
    });
  });

  // Regressão: a dedupe do jobId só vale enquanto o job está retido na fila (200 concluídos), então a mesma
  // assinatura não pode cair na janela de duas execuções diárias seguidas, senão o cliente recebe o aviso de novo.
  it.each([
    ['vencendo', daysFromNow(2.4), 0],
    ['vencida', daysFromNow(-0.4), 1],
  ])(
    'assinatura %s cai na janela de exatamente uma execução diária',
    async (_nome, expiresAt, which) => {
      let hits = 0;
      for (let day = 0; day < 8; day += 1) {
        jest.setSystemTime(NOW + day * DAY_MS);
        prisma.subscription.findMany.mockClear();
        await service.run();
        const { gte, lt, lte } = prisma.subscription.findMany.mock.calls[which][0].where.expiresAt;
        const upper = lt ?? lte;
        if (expiresAt >= gte && expiresAt < upper) hits += 1;
      }
      expect(hits).toBe(1);
    },
  );

  it('nunca escreve em Subscription (apenas findMany é chamado, nenhum update/upsert)', async () => {
    const prismaAny = prisma as unknown as Record<string, unknown>;
    expect(prismaAny.subscription).not.toHaveProperty('update');
    expect(prismaAny.subscription).not.toHaveProperty('updateMany');
    expect(prismaAny.subscription).not.toHaveProperty('upsert');
    await service.run();
    expect(prisma.subscription.findMany).toHaveBeenCalled();
  });

  it('rodar duas vezes no mesmo dia para a mesma assinatura produz o mesmo dedupeKey (jobId estável)', async () => {
    const expiringSoon = {
      userId: 'u-1',
      expiresAt: daysFromNow(1),
      plan: { name: 'Pro' },
      user: { email: 'u1@example.com' },
    };
    prisma.subscription.findMany.mockImplementation(
      // 1ª chamada de cada run é "vencendo"; a 2ª, "venceu".
      () => (prisma.subscription.findMany.mock.calls.length % 2 === 1 ? [expiringSoon] : []),
    );

    await service.run();
    await service.run();

    const calls = mailService.sendSubscriptionExpiringEmail.mock.calls;
    expect(calls).toHaveLength(2);
    // Mesmo expiresAt nas duas execuções -> MailService monta o mesmo dedupeKey (data ISO).
    expect(calls[0][0].expiresAt.toISOString()).toBe(calls[1][0].expiresAt.toISOString());
  });
});
