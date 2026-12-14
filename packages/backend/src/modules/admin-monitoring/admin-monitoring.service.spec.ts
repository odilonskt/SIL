import { AdminMonitoringService } from './admin-monitoring.service';

const MODEL = 'gemini-3.5-flash-lite'; // US$ 0,30 entrada / 2,50 saída por 1M

function build(opts: { rows?: unknown[]; budget?: number; rate?: number; gitSha?: string } = {}) {
  const prisma = {
    aiUsage: { groupBy: jest.fn().mockResolvedValue(opts.rows ?? []) },
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
  };
  const redis = { ping: jest.fn().mockResolvedValue(true) };
  const values: Record<string, unknown> = {
    AI_MONTHLY_BUDGET_BRL: opts.budget ?? 100,
    AI_USD_BRL_RATE: opts.rate ?? 1,
    GIT_SHA: opts.gitSha,
  };
  const config = { get: (k: string, d?: unknown) => values[k] ?? d };
  const service = new AdminMonitoringService(prisma as never, redis as never, config as never);
  return { service, prisma, redis };
}

// Com taxa 1 e orçamento 100, custo US$ X = X%; saída custa 2,50/1M => X% = X*0,4M tokens.
const rowWithPercent = (percent: number) => ({
  model: MODEL,
  _count: { _all: 3 },
  _sum: { promptTokens: 0, outputTokens: percent * 400_000 },
});

describe('AdminMonitoringService.getAiSummary', () => {
  it.each([
    [79, 'ok'],
    [80, 'warning'],
    [99, 'warning'],
    [100, 'exceeded'],
  ])('%s%% do orçamento => %s', async (percent, alert) => {
    const { service } = build({ rows: [rowWithPercent(percent)] });
    const r = await service.getAiSummary();
    expect(r.usagePercent).toBe(percent);
    expect(r.alert).toBe(alert);
  });

  it('mês vazio: tudo zero e alerta ok', async () => {
    const { service } = build();
    expect(await service.getAiSummary(new Date('2026-12-15T12:00:00Z'))).toEqual({
      month: '2026-12',
      calls: 0,
      promptTokens: 0,
      outputTokens: 0,
      estimatedCostBrl: 0,
      budgetBrl: 100,
      usagePercent: 0,
      alert: 'ok',
    });
  });

  it('soma modelos, aplica o câmbio e usa o modelo mais caro como fallback de modelo desconhecido', async () => {
    const { service } = build({
      rate: 5.5,
      budget: 50,
      rows: [
        { model: MODEL, _count: { _all: 2 }, _sum: { promptTokens: 1_000_000, outputTokens: 0 } },
        {
          model: 'modelo-desconhecido',
          _count: { _all: 1 },
          _sum: { promptTokens: 1_000_000, outputTokens: 1_000_000 },
        },
      ],
    });
    const r = await service.getAiSummary();
    // (0,30) + (0,30 + 2,50) = US$ 3,10 * 5,5 = R$ 17,05
    expect(r).toMatchObject({ calls: 3, promptTokens: 2_000_000, outputTokens: 1_000_000 });
    expect(r.estimatedCostBrl).toBeCloseTo(17.05, 4);
    expect(r.usagePercent).toBeCloseTo(34.1, 2);
  });

  it('virada de mês: 23:30 de 30/11 em São Paulo ainda é novembro, 00:30 de 01/12 já é dezembro', async () => {
    const { service, prisma } = build();

    // 30/11 23:30 -03 = 01/12 02:30 UTC
    const nov = await service.getAiSummary(new Date('2026-12-01T02:30:00Z'));
    expect(nov.month).toBe('2026-11');
    expect(prisma.aiUsage.groupBy.mock.calls[0][0].where.createdAt).toEqual({
      gte: new Date('2026-11-01T03:00:00Z'),
      lt: new Date('2026-12-01T03:00:00Z'),
    });

    // 01/12 00:30 -03 = 01/12 03:30 UTC
    const dec = await service.getAiSummary(new Date('2026-12-01T03:30:00Z'));
    expect(dec.month).toBe('2026-12');
    expect(prisma.aiUsage.groupBy.mock.calls[1][0].where.createdAt).toEqual({
      gte: new Date('2026-12-01T03:00:00Z'),
      lt: new Date('2027-01-01T03:00:00Z'),
    });
  });
});

describe('AdminMonitoringService.getHealth', () => {
  it('up quando banco e Redis respondem; usa GIT_SHA como versão', async () => {
    const { service } = build({ gitSha: 'abc123' });
    const r = await service.getHealth();
    expect(r).toMatchObject({ version: 'abc123', database: 'up', redis: 'up' });
    expect(r.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });

  it('down (sem vazar o erro) quando o ping falha', async () => {
    const { service, prisma, redis } = build();
    prisma.$queryRaw.mockRejectedValue(new Error('password authentication failed for user x'));
    redis.ping.mockResolvedValue(false);
    const r = await service.getHealth();
    expect(r.database).toBe('down');
    expect(r.redis).toBe('down');
    expect(JSON.stringify(r)).not.toContain('password');
  });

  it('banco que não responde dentro do timeout vira down', async () => {
    jest.useFakeTimers();
    try {
      const { service, prisma } = build();
      prisma.$queryRaw.mockReturnValue(new Promise(() => undefined));
      const pending = service.getHealth();
      await jest.advanceTimersByTimeAsync(2000);
      expect((await pending).database).toBe('down');
    } finally {
      jest.useRealTimers();
    }
  });
});
