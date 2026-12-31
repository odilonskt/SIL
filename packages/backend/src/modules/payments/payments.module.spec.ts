import type { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import { PaymentsModule } from './payments.module';

describe('PaymentsModule (boot)', () => {
  const build = (token?: string) => {
    const queue = {
      removeJobScheduler: jest.fn().mockResolvedValue(true),
      upsertJobScheduler: jest.fn().mockResolvedValue(undefined),
    };
    const config = { get: jest.fn(() => token) };
    const mod = new PaymentsModule(queue as unknown as Queue, config as unknown as ConfigService);
    return { queue, mod };
  };

  it('com Mercado Pago: remove o agendador antigo do Mercado Pago e agenda a expiração', async () => {
    const { queue, mod } = build('TEST-x');

    await mod.onModuleInit();

    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      'subscription-expire',
      expect.objectContaining({ every: expect.any(Number) }),
      expect.objectContaining({ name: 'expire-subscriptions' }),
    );

    expect(queue.removeJobScheduler).toHaveBeenCalledWith('payment-reconciliation-daily');
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      'payment-expire-pending',
      expect.objectContaining({ every: expect.any(Number) }),
      expect.objectContaining({ name: 'expire-pending' }),
    );
  });

  it('sem Mercado Pago: remove o agendador antigo e só agenda o vencimento das assinaturas (teste grátis)', async () => {
    const { queue, mod } = build(undefined);

    await mod.onModuleInit();

    expect(queue.removeJobScheduler).toHaveBeenCalledWith('payment-reconciliation-daily');
    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(1);
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      'subscription-expire',
      expect.objectContaining({ every: expect.any(Number) }),
      expect.objectContaining({ name: 'expire-subscriptions' }),
    );
  });
});
