import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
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
    const payments = { reconcileStripePayment: jest.fn().mockResolvedValue(false) };
    const planAccess = {
      expireOverdueSubscriptions: jest.fn().mockResolvedValue({ expired: expiredSubscriptions }),
    };
    const service = new PaymentReconciliationService(
      { payment } as unknown as PrismaService,
      planAccess as unknown as PlanAccessService,
      payments as unknown as PaymentsService,
    );
    return { payment, payments, planAccess, service };
  }

  it('só PENDING com expiresAt no passado vira EXPIRED (confirmados e no prazo ficam)', async () => {
    const { payment, service } = build(3);

    const result = await service.expirePending(NOW);

    expect(result).toEqual({ expired: 3, expiredSubscriptions: 0 });
    expect(payment.updateMany).toHaveBeenCalledWith({
      where: { status: 'PENDING', expiresAt: { lt: NOW } },
      data: { status: 'EXPIRED' },
    });
  });

  it('vale para qualquer tipo de pagamento: só o status muda, nada de plano nem de saldo (pacote incluso)', async () => {
    const { payment, service } = build(1);

    await service.expirePending(NOW);

    const [call] = payment.updateMany.mock.calls[0] as [
      { where: Record<string, unknown>; data: Record<string, unknown> },
    ];
    expect(Object.keys(call.where).sort()).toEqual(['expiresAt', 'status']);
    expect(call.data).toEqual({ status: 'EXPIRED' });
  });

  it('rebaixa assinaturas pagas vencidas no mesmo job (#93)', async () => {
    const { planAccess, service } = build(0, 2);

    await expect(service.expirePending(NOW)).resolves.toEqual({
      expired: 0,
      expiredSubscriptions: 2,
    });
    expect(planAccess.expireOverdueSubscriptions).toHaveBeenCalledWith(NOW);
  });

  it('expireSubscriptions só rebaixa assinaturas vencidas, sem tocar em pagamento nem na Stripe', async () => {
    const { payment, payments, planAccess, service } = build(0, 3);

    await expect(service.expireSubscriptions(NOW)).resolves.toEqual({ expired: 3 });

    expect(planAccess.expireOverdueSubscriptions).toHaveBeenCalledWith(NOW);
    expect(payment.updateMany).not.toHaveBeenCalled();
    expect(payment.findMany).not.toHaveBeenCalled();
    expect(payments.reconcileStripePayment).not.toHaveBeenCalled();
  });

  it('é idempotente: sem vencidos devolve 0', async () => {
    const { service } = build(0);
    await expect(service.expirePending(NOW)).resolves.toEqual({
      expired: 0,
      expiredSubscriptions: 0,
    });
  });

  describe('recuperação de pagamento pago na Stripe antes de expirar', () => {
    const OPEN = [{ id: 'p1', externalReference: 'cs_test_1' }];
    // Primeiro lote devolve os candidatos; o seguinte, vazio.
    const withCandidates = (ctx: ReturnType<typeof build>, rows = OPEN) =>
      ctx.payment.findMany.mockResolvedValueOnce(rows).mockResolvedValue([]);

    it('pago na Stripe: a confirmação roda e o job só expira o que sobra', async () => {
      const ctx = build(0);
      withCandidates(ctx);
      ctx.payments.reconcileStripePayment.mockResolvedValue(true);

      await ctx.service.expirePending(NOW);

      expect(ctx.payments.reconcileStripePayment).toHaveBeenCalledWith(OPEN[0]);
      expect(ctx.payment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ provider: 'stripe', status: 'PENDING' }),
        }),
      );
      expect(ctx.payment.updateMany).toHaveBeenCalledWith({
        where: { status: 'PENDING', expiresAt: { lt: NOW } },
        data: { status: 'EXPIRED' },
      });
    });

    it('ainda não pago: segue para a expiração normal', async () => {
      const ctx = build(1);
      withCandidates(ctx);

      await expect(ctx.service.expirePending(NOW)).resolves.toMatchObject({ expired: 1 });
      expect(ctx.payment.updateMany.mock.calls[0][0].where).not.toHaveProperty('id');
    });

    it('erro da Stripe: o Payment NÃO expira (fica PENDING para a próxima rodada)', async () => {
      const ctx = build(0);
      withCandidates(ctx);
      ctx.payments.reconcileStripePayment.mockRejectedValue(new Error('stripe down'));

      await ctx.service.expirePending(NOW);

      expect(ctx.payment.updateMany).toHaveBeenCalledWith({
        where: { status: 'PENDING', expiresAt: { lt: NOW }, id: { notIn: ['p1'] } },
        data: { status: 'EXPIRED' },
      });
    });
  });
});
