import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { RedisService } from '../../shared/redis/redis.service';
import { PaymentReconciliationService } from './payment-reconciliation.service';
import { PaymentsService } from './payments.service';

// Relógio simulado: nada depende do relógio real.
const NOW = new Date('2026-11-06T12:00:00.000Z');

describe('PaymentReconciliationService.expirePending (checkout vencido)', () => {
  function build(count: number, expiredSubscriptions = 0) {
    const payment = {
      updateMany: jest.fn().mockResolvedValue({ count }),
      findMany: jest.fn().mockResolvedValue([]),
    };
    const payments = { reconcilePayment: jest.fn().mockResolvedValue(false) };
    const planAccess = {
      expireOverdueSubscriptions: jest.fn().mockResolvedValue({ expired: expiredSubscriptions }),
    };
    // SET NX do Redis: a mesma chave só é reservada uma vez dentro do TTL.
    const claimed = new Set<string>();
    const redis = {
      claimOnce: jest.fn(async (key: string) => !claimed.has(key) && !!claimed.add(key)),
    };
    const service = new PaymentReconciliationService(
      { payment } as unknown as PrismaService,
      planAccess as unknown as PlanAccessService,
      payments as unknown as PaymentsService,
      redis as unknown as RedisService,
    );
    return { payment, payments, planAccess, redis, service };
  }

  describe('releitura de EXPIRED/FAILED (Pix/boleto pago tarde e webhook perdido)', () => {
    const closed = (ids: string[]) => {
      const ctx = build(0);
      ctx.payment.findMany.mockImplementation(async ({ where }) =>
        where.status === 'PENDING'
          ? []
          : ids.filter((id) => id > where.id.gt).map((id) => ({ id })),
      );
      return ctx;
    };

    it('consulta os dos últimos 7 dias, uma vez por intervalo', async () => {
      const ctx = closed(['p1', 'p2']);

      await ctx.service.expirePending(NOW);
      await ctx.service.expirePending(NOW);

      expect(ctx.payments.reconcilePayment.mock.calls).toEqual([['p1'], ['p2']]);
      expect(ctx.redis.claimOnce).toHaveBeenCalledWith('payments:recheck:p1', 6 * 60 * 60);
      expect(ctx.payment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: { in: ['EXPIRED', 'FAILED'] },
            provider: 'mercadopago',
            createdAt: { gte: new Date('2026-10-30T12:00:00.000Z') },
          }),
        }),
      );
    });

    it('teto por rodada: o resto fica para a seguinte', async () => {
      const ids = Array.from({ length: 150 }, (_, i) => `p${String(i).padStart(3, '0')}`);
      const ctx = closed(ids);

      await ctx.service.expirePending(NOW);
      expect(ctx.payments.reconcilePayment).toHaveBeenCalledTimes(100);

      await ctx.service.expirePending(NOW);
      expect(ctx.payments.reconcilePayment).toHaveBeenCalledTimes(150);
    });

    it('erro do provedor em um não impede os outros nem o job', async () => {
      const ctx = closed(['p1', 'p2']);
      ctx.payments.reconcilePayment.mockRejectedValueOnce(new Error('mp down'));

      await expect(ctx.service.expirePending(NOW)).resolves.toBeDefined();

      expect(ctx.payments.reconcilePayment).toHaveBeenCalledTimes(2);
    });
  });

  it('só PENDING com expiresAt no passado vira EXPIRED (confirmados e no prazo ficam)', async () => {
    const { payment, service } = build(3);

    const result = await service.expirePending(NOW);

    expect(result).toEqual({ expired: 3, expiredSubscriptions: 0 });
    expect(payment.updateMany).toHaveBeenCalledWith({
      where: { status: 'PENDING', expiresAt: { lt: NOW } },
      data: { status: 'EXPIRED' },
    });
  });

  it('rebaixa assinaturas pagas vencidas no mesmo job (#93)', async () => {
    const { planAccess, service } = build(0, 2);

    await expect(service.expirePending(NOW)).resolves.toEqual({
      expired: 0,
      expiredSubscriptions: 2,
    });
    expect(planAccess.expireOverdueSubscriptions).toHaveBeenCalledWith(NOW);
  });

  it('expireSubscriptions só rebaixa assinaturas vencidas, sem tocar em pagamento nem no provedor', async () => {
    const { payment, payments, planAccess, service } = build(0, 3);

    await expect(service.expireSubscriptions(NOW)).resolves.toEqual({ expired: 3 });

    expect(planAccess.expireOverdueSubscriptions).toHaveBeenCalledWith(NOW);
    expect(payment.updateMany).not.toHaveBeenCalled();
    expect(payment.findMany).not.toHaveBeenCalled();
    expect(payments.reconcilePayment).not.toHaveBeenCalled();
  });

  describe('recuperação de pagamento pago no Mercado Pago antes de expirar', () => {
    // Primeiro lote devolve os candidatos; o seguinte, vazio.
    const withCandidates = (ctx: ReturnType<typeof build>) =>
      ctx.payment.findMany.mockResolvedValueOnce([{ id: 'p1' }]).mockResolvedValue([]);

    it('pago: a confirmação roda e o job só expira o que sobra', async () => {
      const ctx = build(0);
      withCandidates(ctx);
      ctx.payments.reconcilePayment.mockResolvedValue(true);

      await ctx.service.expirePending(NOW);

      expect(ctx.payments.reconcilePayment).toHaveBeenCalledWith('p1');
      expect(ctx.payment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ provider: 'mercadopago', status: 'PENDING' }),
        }),
      );
      expect(ctx.payment.updateMany).toHaveBeenCalledWith({
        where: { status: 'PENDING', expiresAt: { lt: NOW } },
        data: { status: 'EXPIRED' },
      });
    });

    it('erro do provedor: o Payment NÃO expira (fica PENDING para a próxima rodada)', async () => {
      const ctx = build(0);
      withCandidates(ctx);
      ctx.payments.reconcilePayment.mockRejectedValue(new Error('mp down'));

      await ctx.service.expirePending(NOW);

      expect(ctx.payment.updateMany).toHaveBeenCalledWith({
        where: { status: 'PENDING', expiresAt: { lt: NOW }, id: { notIn: ['p1'] } },
        data: { status: 'EXPIRED' },
      });
    });
  });
});
