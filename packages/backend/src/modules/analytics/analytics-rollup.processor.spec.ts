import { AnalyticsRollupProcessor } from './analytics-rollup.processor';
import { DEFAULT_ROLLUP_DAYS } from './analytics-rollup.service';

describe('AnalyticsRollupProcessor', () => {
  const result = { days: 3, linkRows: 1, channelRows: 1 };
  let rollup: { rollup: jest.Mock };
  let processor: AnalyticsRollupProcessor;

  beforeEach(() => {
    rollup = { rollup: jest.fn().mockResolvedValue(result) };
    processor = new AnalyticsRollupProcessor(rollup as never);
  });

  it('usa os dias do job (backfill)', async () => {
    await expect(
      processor.process({ name: 'backfill', data: { days: 90 } } as never),
    ).resolves.toBe(result);
    expect(rollup.rollup).toHaveBeenCalledWith(90);
  });

  it('sem dados no job, usa a janela curta padrão', async () => {
    await processor.process({ name: 'run', data: undefined } as never);

    expect(rollup.rollup).toHaveBeenCalledWith(DEFAULT_ROLLUP_DAYS);
  });
});
