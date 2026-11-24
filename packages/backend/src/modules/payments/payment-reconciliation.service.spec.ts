import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PaymentReconciliationService } from './payment-reconciliation.service';

// Relógio simulado: nada depende do relógio real.
const NOW = new Date('2026-11-06T12:00:00.000Z');

describe('PaymentReconciliationService.expirePending (checkout vencido)', () => {
  function build(count: number, expiredSubscriptions = 0) {
    const payment = { updateMany: jest.fn().mockResolvedValue({ count }) };
    const planAccess = {
      expireOverdueSubscriptions: jest.fn().mockResolvedValue({ expired: expiredSubscriptions }),
    };
    const service = new PaymentReconciliationService(
      { payment } as unknown as PrismaService,
      planAccess as unknown as PlanAccessService,
    );
    return { payment, planAccess, service };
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

  it('é idempotente: sem vencidos devolve 0', async () => {
    const { service } = build(0);
    await expect(service.expirePending(NOW)).resolves.toEqual({
      expired: 0,
      expiredSubscriptions: 0,
    });
  });
});
