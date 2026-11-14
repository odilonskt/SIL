import { AnalyticsModule } from './analytics.module';
import { BACKFILL_ROLLUP_DAYS } from './analytics-rollup.service';

describe('AnalyticsModule (agendamento do rollup)', () => {
  let queue: { upsertJobScheduler: jest.Mock; add: jest.Mock };
  let count: jest.Mock;
  let module: AnalyticsModule;

  beforeEach(() => {
    queue = { upsertJobScheduler: jest.fn(), add: jest.fn() };
    count = jest.fn().mockResolvedValue(0);
    module = new AnalyticsModule(
      queue as never,
      {
        affiliateLinkClickDaily: { count },
      } as never,
    );
  });

  it('agenda o rollup de hora em hora com id fixo (uma execução mesmo com várias instâncias)', async () => {
    await module.onModuleInit();

    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      'analytics-rollup-hourly',
      { every: 3_600_000 },
      expect.objectContaining({ name: 'run' }),
    );
  });

  it('tabela vazia: enfileira um único backfill com jobId fixo', async () => {
    await module.onModuleInit();

    expect(queue.add).toHaveBeenCalledWith(
      'backfill',
      { days: BACKFILL_ROLLUP_DAYS },
      expect.objectContaining({ jobId: 'analytics-rollup-backfill' }),
    );
  });

  it('tabela com dados: não enfileira backfill', async () => {
    count.mockResolvedValue(10);

    await module.onModuleInit();

    expect(queue.add).not.toHaveBeenCalled();
  });

  it('falha ao checar/enfileirar o backfill (ex.: migration pendente) não derruba o app', async () => {
    count.mockRejectedValue(new Error('relation does not exist'));

    await expect(module.onModuleInit()).resolves.toBeUndefined();
    expect(queue.upsertJobScheduler).toHaveBeenCalled();
  });
});
