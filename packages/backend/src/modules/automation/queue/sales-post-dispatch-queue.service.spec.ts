import { Queue } from 'bullmq';
import { SalesPostDispatchQueueService } from './sales-post-dispatch-queue.service';

describe('SalesPostDispatchQueueService.enqueue', () => {
  const build = () => {
    const queue = {
      add: jest.fn().mockResolvedValue(undefined),
      getJob: jest.fn().mockResolvedValue(null),
    };
    return { queue, service: new SalesPostDispatchQueueService(queue as unknown as Queue) };
  };

  afterEach(() => jest.useRealTimers());

  it('usa jobId determinístico: enfileirar o mesmo post duas vezes não cria dois jobs', async () => {
    const { queue, service } = build();

    await service.enqueue('post-1');
    await service.enqueue('post-1');

    const ids = queue.add.mock.calls.map(([, , opts]) => opts.jobId);
    expect(ids).toEqual(['sales-post-dispatch-post-1', 'sales-post-dispatch-post-1']);
    expect(ids[0]).not.toContain(':');
  });

  it('sem horário não há delay; com horário futuro o delay é a diferença', async () => {
    jest.useFakeTimers({ now: new Date('2026-11-07T10:00:00.000Z') });
    const { queue, service } = build();

    await service.enqueue('post-1');
    await service.enqueue('post-2', new Date('2026-11-07T12:00:00.000Z'));
    await service.enqueue('post-3', new Date('2026-11-07T09:00:00.000Z'));

    expect(queue.add.mock.calls[0][2]).not.toHaveProperty('delay');
    expect(queue.add.mock.calls[1][2].delay).toBe(2 * 60 * 60 * 1000);
    expect(queue.add.mock.calls[2][2]).not.toHaveProperty('delay');
  });

  it('mantém as tentativas e o backoff exponencial do dispatch', async () => {
    const { queue, service } = build();
    await service.enqueue('post-1');
    expect(queue.add.mock.calls[0][2]).toMatchObject({
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    });
  });

  it('remove um job concluído ou falho com o mesmo jobId antes de reenfileirar (senão o BullMQ ignora o add, #60)', async () => {
    const { queue, service } = build();
    const remove = jest.fn().mockResolvedValue(undefined);
    queue.getJob.mockResolvedValue({ getState: jest.fn().mockResolvedValue('failed'), remove });

    await service.enqueue('post-1');

    expect(queue.getJob).toHaveBeenCalledWith('sales-post-dispatch-post-1');
    expect(remove).toHaveBeenCalledTimes(1);
    expect(queue.add).toHaveBeenCalledTimes(1);
  });

  it.each(['waiting', 'active', 'delayed'])(
    'job %s não é removido: a dedupe do BullMQ é o que se quer (#67)',
    async (state) => {
      const { queue, service } = build();
      const remove = jest.fn();
      queue.getJob.mockResolvedValue({ getState: jest.fn().mockResolvedValue(state), remove });

      await service.enqueue('post-1');

      expect(remove).not.toHaveBeenCalled();
    },
  );
});

describe('SalesPostDispatchQueueService.remove', () => {
  const build = (job: unknown) => {
    const queue = { getJob: jest.fn().mockResolvedValue(job) };
    return { queue, service: new SalesPostDispatchQueueService(queue as unknown as Queue) };
  };

  it('remove o job agendado pelo jobId determinístico', async () => {
    const job = { getState: jest.fn().mockResolvedValue('delayed'), remove: jest.fn() };
    const { queue, service } = build(job);

    await expect(service.remove('post-1')).resolves.toBe(true);
    expect(queue.getJob).toHaveBeenCalledWith('sales-post-dispatch-post-1');
    expect(job.remove).toHaveBeenCalled();
  });

  it('não remove job ativo nem falha sem job', async () => {
    const active = { getState: jest.fn().mockResolvedValue('active'), remove: jest.fn() };
    await expect(build(active).service.remove('post-1')).resolves.toBe(false);
    expect(active.remove).not.toHaveBeenCalled();
    await expect(build(null).service.remove('post-1')).resolves.toBe(false);
  });
});
