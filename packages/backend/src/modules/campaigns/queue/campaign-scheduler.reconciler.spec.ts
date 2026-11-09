import { Logger } from '@nestjs/common';
import { CampaignSchedulerReconciler } from './campaign-scheduler.reconciler';

type CampaignRow = { id: string; intervalMinutes: number };

describe('CampaignSchedulerReconciler (#69)', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const build = (pages: CampaignRow[][] = []) => {
    const findMany = jest.fn().mockResolvedValue([]);
    pages.forEach((page) => findMany.mockResolvedValueOnce(page));
    const prisma = { campaign: { findMany } };
    const queue = { upsertRepeatable: jest.fn().mockResolvedValue(undefined) };
    const reconciler = new CampaignSchedulerReconciler(prisma as never, queue as never);
    return { reconciler, findMany, queue };
  };
  const rows = (n: number): CampaignRow[] =>
    Array.from({ length: n }, (_, i) => ({ id: `c${i}`, intervalMinutes: 60 }));

  it('recria o agendamento de cada campanha ACTIVE que não é MANUAL, com o intervalo dela', async () => {
    const { reconciler, findMany, queue } = build([
      [
        { id: 'a', intervalMinutes: 30 },
        { id: 'b', intervalMinutes: 120 },
      ],
    ]);

    await expect(reconciler.reconcile()).resolves.toEqual({ scheduled: 2, failed: 0 });

    expect(findMany.mock.calls[0][0].where).toEqual({
      status: 'ACTIVE',
      approvalMode: { not: 'MANUAL' },
    });
    expect(queue.upsertRepeatable).toHaveBeenCalledWith('a', 30);
    expect(queue.upsertRepeatable).toHaveBeenCalledWith('b', 120);
  });

  it('não chama a fila quando não há campanha para agendar', async () => {
    const { reconciler, queue } = build();

    await expect(reconciler.reconcile()).resolves.toEqual({ scheduled: 0, failed: 0 });

    expect(queue.upsertRepeatable).not.toHaveBeenCalled();
  });

  it('pagina: segue do cursor da página cheia e para na página incompleta', async () => {
    const { reconciler, findMany, queue } = build([rows(200), rows(1)]);

    await expect(reconciler.reconcile()).resolves.toEqual({ scheduled: 201, failed: 0 });

    expect(findMany).toHaveBeenCalledTimes(2);
    expect(findMany.mock.calls[1][0]).toMatchObject({ skip: 1, cursor: { id: 'c199' } });
    expect(queue.upsertRepeatable).toHaveBeenCalledTimes(201);
  });

  it('uma campanha com falha na fila não impede as demais e é contada', async () => {
    const { reconciler, queue } = build([rows(3)]);
    queue.upsertRepeatable.mockRejectedValueOnce(new Error('redis fora'));

    await expect(reconciler.reconcile()).resolves.toEqual({ scheduled: 2, failed: 1 });

    expect(queue.upsertRepeatable).toHaveBeenCalledTimes(3);
  });

  it('onApplicationBootstrap nunca lança: erro de banco vira só log', async () => {
    const { reconciler, findMany } = build();
    findMany.mockRejectedValue(new Error('banco fora'));

    await expect(reconciler.onApplicationBootstrap()).resolves.toBeUndefined();
  });
});
