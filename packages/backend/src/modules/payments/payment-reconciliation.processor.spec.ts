import type { Job } from 'bullmq';
import { PaymentReconciliationProcessor } from './payment-reconciliation.processor';
import { PaymentReconciliationService } from './payment-reconciliation.service';

describe('PaymentReconciliationProcessor', () => {
  const build = () => {
    const service = {
      expirePending: jest.fn().mockResolvedValue({ expired: 4, expiredSubscriptions: 1 }),
    };
    const processor = new PaymentReconciliationProcessor(
      service as unknown as PaymentReconciliationService,
    );
    return { service, processor };
  };

  it('job expire-pending expira os PENDING vencidos', async () => {
    const { service, processor } = build();

    const result = await processor.process({ name: 'expire-pending' } as Job);

    expect(result).toEqual({ expired: 4, expiredSubscriptions: 1 });
    expect(service.expirePending).toHaveBeenCalledTimes(1);
  });

  it('job desconhecido (o `reconcile` do Mercado Pago, removido) é ignorado sem tocar em nada', async () => {
    const { service, processor } = build();

    const result = await processor.process({ name: 'reconcile' } as Job);

    expect(result).toEqual({ ignored: true });
    expect(service.expirePending).not.toHaveBeenCalled();
  });
});
