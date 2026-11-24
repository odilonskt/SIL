import type { Job } from 'bullmq';
import { PaymentReconciliationProcessor } from './payment-reconciliation.processor';
import { PaymentReconciliationService } from './payment-reconciliation.service';

describe('PaymentReconciliationProcessor', () => {
  const build = () => {
    const service = {
      reconcile: jest.fn().mockResolvedValue({ checked: 2, newFindings: 1 }),
      expirePending: jest.fn().mockResolvedValue({ expired: 4, expiredSubscriptions: 1 }),
    };
    const processor = new PaymentReconciliationProcessor(
      service as unknown as PaymentReconciliationService,
    );
    return { service, processor };
  };

  it('job expire-pending expira os PENDING vencidos e não roda a reconciliação do Mercado Pago', async () => {
    const { service, processor } = build();

    const result = await processor.process({ name: 'expire-pending' } as Job);

    expect(result).toEqual({ expired: 4, expiredSubscriptions: 1 });
    expect(service.expirePending).toHaveBeenCalledTimes(1);
    expect(service.reconcile).not.toHaveBeenCalled();
  });

  it('job reconcile continua rodando a reconciliação diária', async () => {
    const { service, processor } = build();

    const result = await processor.process({ name: 'reconcile' } as Job);

    expect(result).toEqual({ checked: 2, newFindings: 1 });
    expect(service.expirePending).not.toHaveBeenCalled();
  });
});
