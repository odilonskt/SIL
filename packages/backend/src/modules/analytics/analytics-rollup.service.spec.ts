import { AnalyticsRollupService, MAX_ROLLUP_DAYS, utcDay } from './analytics-rollup.service';

const DAY_MS = 86_400_000;
const NOW = new Date('2026-11-14T15:30:00.000Z');

/** Respostas das 4 consultas brutas de um dia, na ordem em que o serviço as dispara. */
interface DayData {
  links?: object[];
  channels?: object[];
  hours?: object[];
  posts?: object[];
}

function setup(dayData: (day: Date) => DayData = () => ({})) {
  const days: Date[] = [];
  const queryRaw = jest.fn();
  const tx = {
    affiliateLinkClickDaily: { deleteMany: jest.fn(), createMany: jest.fn() },
    channelPerformanceDaily: { deleteMany: jest.fn(), createMany: jest.fn() },
  };
  const calls: string[] = [];
  tx.affiliateLinkClickDaily.deleteMany.mockImplementation(() => calls.push('del-link'));
  tx.affiliateLinkClickDaily.createMany.mockImplementation(() => calls.push('add-link'));
  tx.channelPerformanceDaily.deleteMany.mockImplementation(() => calls.push('del-channel'));
  tx.channelPerformanceDaily.createMany.mockImplementation(() => calls.push('add-channel'));

  // O serviço dispara as 4 consultas em Promise.all; a ordem das chamadas dentro de um dia é fixa.
  queryRaw.mockImplementation((query: { values: unknown[] }) => {
    const start = query.values[0] as Date;
    if (days.at(-1)?.getTime() !== start.getTime()) days.push(start);
    const data = dayData(start);
    const index = queryRaw.mock.calls.length - 1;
    const slot = (['links', 'channels', 'hours', 'posts'] as const)[index % 4];
    return Promise.resolve(data[slot] ?? []);
  });

  const prisma = {
    $queryRaw: queryRaw,
    $transaction: jest.fn(async (fn: (t: typeof tx) => Promise<void>) => fn(tx)),
  };
  return { service: new AnalyticsRollupService(prisma as never), prisma, tx, calls, queryRaw };
}

describe('AnalyticsRollupService', () => {
  it('recalcula os N dias até hoje (UTC), do mais antigo ao mais novo, e troca cada dia numa transação', async () => {
    const { service, prisma, tx } = setup();

    const result = await service.rollup(3, NOW);

    expect(result).toEqual({ days: 3, linkRows: 0, channelRows: 0 });
    expect(prisma.$transaction).toHaveBeenCalledTimes(3);
    const deletedDays = tx.affiliateLinkClickDaily.deleteMany.mock.calls.map((c) =>
      (c[0].where.date as Date).toISOString(),
    );
    expect(deletedDays).toEqual([
      '2026-11-12T00:00:00.000Z',
      '2026-11-13T00:00:00.000Z',
      '2026-11-14T00:00:00.000Z',
    ]);
  });

  it('janela de consulta de cada dia é [00:00, 24:00) UTC', async () => {
    const { service, queryRaw } = setup();

    await service.rollup(1, NOW);

    expect(queryRaw).toHaveBeenCalledTimes(4);
    for (const [query] of queryRaw.mock.calls) {
      expect((query.values[0] as Date).toISOString()).toBe('2026-11-14T00:00:00.000Z');
      expect((query.values[1] as Date).getTime() - (query.values[0] as Date).getTime()).toBe(
        DAY_MS,
      );
    }
  });

  it('as consultas excluem robôs e o rollup de link/canal só olha cliques do dono via join', async () => {
    const { service, queryRaw } = setup();

    await service.rollup(1, NOW);

    const sql = queryRaw.mock.calls.map(([q]) => (q.strings as string[]).join('?'));
    for (const text of sql.slice(0, 3)) {
      expect(text).toContain('"isBot" = false');
      expect(text).toContain('JOIN "AffiliateLink"');
    }
    expect(sql[3]).toContain(`'SENT'`);
    // Nenhuma consulta devolve ip ou userAgent crus: só COUNT(DISTINCT ip).
    for (const text of sql) expect(text).not.toMatch(/SELECT[^]*c\."userAgent"/);
  });

  it('apaga antes de gravar (idempotência) e grava link e canal', async () => {
    const { service, calls } = setup(() => ({
      links: [
        { userId: 'u1', affiliateLinkId: 'l1', platform: 'TELEGRAM', clicks: 5, uniqueClicks: 3 },
        { userId: 'u1', affiliateLinkId: 'l1', platform: null, clicks: 2, uniqueClicks: 2 },
      ],
      channels: [{ userId: 'u1', platform: 'TELEGRAM', clicks: 5, uniqueClicks: 3 }],
    }));

    await service.rollup(1, NOW);

    expect(calls).toEqual(['del-link', 'add-link', 'del-channel', 'add-channel']);
  });

  it('rodar duas vezes grava exatamente o mesmo conteúdo (nada soma duas vezes)', async () => {
    const data = {
      links: [{ userId: 'u1', affiliateLinkId: 'l1', platform: 'X', clicks: 4, uniqueClicks: 4 }],
    };
    const { service, tx } = setup(() => data);

    await service.rollup(1, NOW);
    await service.rollup(1, NOW);

    const [first, second] = tx.affiliateLinkClickDaily.createMany.mock.calls;
    expect(first[0]).toEqual(second[0]);
    expect(tx.affiliateLinkClickDaily.deleteMany).toHaveBeenCalledTimes(2);
  });

  it('linha de link guarda userId do dono, dia, canal e contagens, sem ip nem userAgent', async () => {
    const { service, tx } = setup(() => ({
      links: [{ userId: 'u1', affiliateLinkId: 'l1', platform: null, clicks: 2, uniqueClicks: 1 }],
    }));

    await service.rollup(1, NOW);

    expect(tx.affiliateLinkClickDaily.createMany).toHaveBeenCalledWith({
      data: [
        {
          userId: 'u1',
          affiliateLinkId: 'l1',
          date: utcDay(NOW),
          platform: null,
          clicks: 2,
          uniqueClicks: 1,
        },
      ],
    });
  });

  it('junta cliques, cliques por hora e posts enviados na mesma linha de canal', async () => {
    const { service, tx } = setup(() => ({
      channels: [{ userId: 'u1', platform: 'TELEGRAM', clicks: 7, uniqueClicks: 5 }],
      hours: [
        { userId: 'u1', platform: 'TELEGRAM', hour: 9, clicks: 4 },
        { userId: 'u1', platform: 'TELEGRAM', hour: 21, clicks: 3 },
      ],
      posts: [
        { userId: 'u1', platform: 'TELEGRAM', posts: 2 },
        // canal com post e sem clique ainda ganha linha (clicks 0)
        { userId: 'u1', platform: 'DISCORD', posts: 1 },
        { userId: 'u2', platform: 'TELEGRAM', posts: 9 },
      ],
    }));

    const result = await service.rollup(1, NOW);

    expect(result.channelRows).toBe(3);
    const rows = tx.channelPerformanceDaily.createMany.mock.calls[0][0].data as Array<{
      userId: string;
      platform: string;
      postsSent: number;
      clicks: number;
      uniqueClicks: number;
      clicksByHour: number[];
    }>;
    const tg = rows.find((r) => r.userId === 'u1' && r.platform === 'TELEGRAM')!;
    expect(tg).toMatchObject({ postsSent: 2, clicks: 7, uniqueClicks: 5 });
    expect(tg.clicksByHour).toHaveLength(24);
    expect(tg.clicksByHour[9]).toBe(4);
    expect(tg.clicksByHour[21]).toBe(3);
    expect(tg.clicksByHour.reduce((a, b) => a + b, 0)).toBe(7);
    expect(rows.find((r) => r.platform === 'DISCORD')).toMatchObject({ postsSent: 1, clicks: 0 });
    // posts de outro usuário não vazam para a linha do u1
    expect(rows.find((r) => r.userId === 'u2')).toMatchObject({ postsSent: 9, clicks: 0 });
  });

  it('grava em lotes de 1000 linhas', async () => {
    const links = Array.from({ length: 2500 }, (_, i) => ({
      userId: 'u1',
      affiliateLinkId: `l${i}`,
      platform: null,
      clicks: 1,
      uniqueClicks: 1,
    }));
    const { service, tx } = setup(() => ({ links }));

    await service.rollup(1, NOW);

    expect(tx.affiliateLinkClickDaily.createMany.mock.calls.map((c) => c[0].data.length)).toEqual([
      1000, 1000, 500,
    ]);
  });

  it.each([
    [0, 1],
    [-5, 1],
    [1.5, 3],
    [Number.NaN, 3],
    [10_000, MAX_ROLLUP_DAYS],
  ])('days=%p vira %p dias (limite e valor inválido)', async (input, expected) => {
    const { service } = setup();

    const result = await service.rollup(input, NOW);

    expect(result.days).toBe(expected);
  });

  it('falha numa consulta: nada é gravado naquele dia', async () => {
    const { service, prisma } = setup();
    prisma.$queryRaw.mockRejectedValueOnce(new Error('db fora'));

    await expect(service.rollup(1, NOW)).rejects.toThrow('db fora');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
