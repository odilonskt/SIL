import { MIN_SAMPLE } from './channel-analytics.util';
import {
  ChannelPerformanceService,
  MIN_CORRELATION_DAYS,
  pearson,
} from './channel-performance.service';

const NOW = new Date('2026-11-14T15:30:00.000Z');

const hours = (byHour: Record<number, number> = {}) =>
  Array.from({ length: 24 }, (_, h) => byHour[h] ?? 0);

function row(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    userId: 'u1',
    date: new Date('2026-11-10T00:00:00.000Z'),
    platform: 'TELEGRAM',
    postsSent: 1,
    clicks: 0,
    uniqueClicks: 0,
    clicksByHour: hours(),
    ...overrides,
  };
}

describe('pearson', () => {
  it('correlação perfeita positiva e negativa', () => {
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBe(1);
    expect(pearson([1, 2, 3, 4], [8, 6, 4, 2])).toBe(-1);
  });

  it('série constante não tem coeficiente (null, não NaN)', () => {
    expect(pearson([2, 2, 2], [1, 5, 9])).toBeNull();
    expect(pearson([1, 5, 9], [3, 3, 3])).toBeNull();
  });

  it('menos de 2 pontos ou tamanhos diferentes: null', () => {
    expect(pearson([1], [1])).toBeNull();
    expect(pearson([1, 2], [1])).toBeNull();
  });
});

describe('ChannelPerformanceService', () => {
  let findMany: jest.Mock;
  let service: ChannelPerformanceService;

  beforeEach(() => {
    findMany = jest.fn().mockResolvedValue([]);
    service = new ChannelPerformanceService({
      channelPerformanceDaily: { findMany },
    } as never);
  });

  it('filtra pelo dono e pela janela, com teto de linhas', async () => {
    await service.getChannelPerformance('user-A', 30, NOW);

    const arg = findMany.mock.calls[0][0];
    expect(arg.where.userId).toBe('user-A');
    expect((arg.where.date.gte as Date).toISOString()).toBe('2026-10-16T00:00:00.000Z');
    expect(arg.take).toBeGreaterThan(0);
  });

  it('sem dados: lista vazia, em UTC e marcada como vinda do rollup', async () => {
    expect(await service.getChannelPerformance('u', 7, NOW)).toEqual({
      days: 7,
      timezone: 'UTC',
      source: 'rollup',
      truncated: false,
      channels: [],
    });
  });

  it('poucos dias: devolve só n e sufficient:false, sem coeficiente', async () => {
    findMany.mockResolvedValue(
      Array.from({ length: MIN_CORRELATION_DAYS - 1 }, (_, i) =>
        row({ postsSent: i + 1, clicks: (i + 1) * 2 }),
      ),
    );

    const { channels } = await service.getChannelPerformance('u', 30, NOW);

    expect(channels[0].postsVsClicks).toEqual({ sufficient: false, n: MIN_CORRELATION_DAYS - 1 });
  });

  it('amostra suficiente: coeficiente de Pearson entre posts e cliques por dia', async () => {
    findMany.mockResolvedValue(
      Array.from({ length: MIN_CORRELATION_DAYS }, (_, i) =>
        row({ postsSent: i + 1, clicks: (i + 1) * 2 }),
      ),
    );

    const { channels } = await service.getChannelPerformance('u', 30, NOW);

    expect(channels[0].postsVsClicks).toEqual({
      sufficient: true,
      n: MIN_CORRELATION_DAYS,
      coefficient: 1,
    });
  });

  it('série sem variação: sufficient mas coefficient null', async () => {
    findMany.mockResolvedValue(
      Array.from({ length: MIN_CORRELATION_DAYS }, () => row({ postsSent: 2, clicks: 5 })),
    );

    const { channels } = await service.getChannelPerformance('u', 30, NOW);

    expect(channels[0].postsVsClicks).toEqual({
      sufficient: true,
      n: MIN_CORRELATION_DAYS,
      coefficient: null,
    });
  });

  it('soma totais por canal e ordena por cliques (empate por nome)', async () => {
    findMany.mockResolvedValue([
      row({ platform: 'DISCORD', postsSent: 1, clicks: 3, uniqueClicks: 2 }),
      row({ platform: 'DISCORD', postsSent: 2, clicks: 4, uniqueClicks: 3 }),
      row({ platform: 'TELEGRAM', postsSent: 1, clicks: 9, uniqueClicks: 6 }),
      row({ platform: 'X', postsSent: 1, clicks: 7, uniqueClicks: 7 }),
    ]);

    const { channels } = await service.getChannelPerformance('u', 30, NOW);

    // TELEGRAM 9 cliques; DISCORD e X empatam em 7 e desempatam pelo nome.
    expect(channels.map((c) => c.platform)).toEqual(['TELEGRAM', 'DISCORD', 'X']);
    expect(channels[1]).toMatchObject({
      platform: 'DISCORD',
      activeDays: 2,
      postsSent: 3,
      clicks: 7,
      uniqueClicks: 5,
    });
  });

  it('horário x cliques só aparece com MIN_SAMPLE cliques e soma as 24 horas dos dias', async () => {
    findMany.mockResolvedValue([
      row({ clicks: 20, clicksByHour: hours({ 9: 15, 21: 5 }) }),
      row({ clicks: 15, clicksByHour: hours({ 9: 5, 10: 10 }) }),
    ]);

    const { channels } = await service.getChannelPerformance('u', 30, NOW);

    const hourOfDay = channels[0].hourOfDay as {
      sufficient: boolean;
      n: number;
      series: Array<{ hour: number; clicks: number }>;
    };
    expect(hourOfDay.sufficient).toBe(true);
    expect(hourOfDay.n).toBe(35);
    expect(hourOfDay.series).toHaveLength(24);
    expect(hourOfDay.series[9]).toEqual({ hour: 9, clicks: 20 });
    expect(hourOfDay.series[10]).toEqual({ hour: 10, clicks: 10 });
    expect(hourOfDay.series[21]).toEqual({ hour: 21, clicks: 5 });
  });

  it('abaixo de MIN_SAMPLE cliques não devolve série por hora', async () => {
    findMany.mockResolvedValue([
      row({ clicks: MIN_SAMPLE - 1, clicksByHour: hours({ 9: MIN_SAMPLE - 1 }) }),
    ]);

    const { channels } = await service.getChannelPerformance('u', 30, NOW);

    expect(channels[0].hourOfDay).toEqual({ sufficient: false, n: MIN_SAMPLE - 1 });
  });
});
