import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../shared/prisma/prisma.service';
import { BotAnalyticsService } from './bot-analytics.service';

type SqlLike = { sql: string; values: unknown[] };
const sqlOf = (call: unknown[]) => call[0] as SqlLike;

describe('BotAnalyticsService', () => {
  let service: BotAnalyticsService;
  let groupBy: jest.Mock;
  let queryRaw: jest.Mock;
  let botFindMany: jest.Mock;
  let sentRows: unknown[];
  let clickRows: unknown[];
  let topRows: unknown[];

  beforeEach(async () => {
    sentRows = [];
    clickRows = [];
    topRows = [];
    groupBy = jest.fn().mockResolvedValue([{ botTemplateId: 'bot-1', _count: { _all: 2 } }]);
    botFindMany = jest.fn().mockResolvedValue([{ id: 'bot-1', name: 'Ofertas do dia' }]);
    // Roteia pela forma do SQL: topo (ROW_NUMBER), cliques (AffiliateLinkClick) ou envios (SalesPostTarget).
    queryRaw = jest.fn().mockImplementation((q: SqlLike) => {
      if (q.sql.includes('ROW_NUMBER')) return Promise.resolve(topRows);
      if (q.sql.includes('FROM "AffiliateLinkClick"')) return Promise.resolve(clickRows);
      return Promise.resolve(sentRows);
    });
    const module = await Test.createTestingModule({
      providers: [
        BotAnalyticsService,
        {
          provide: PrismaService,
          useValue: {
            campaign: { groupBy },
            botTemplate: { findMany: botFindMany },
            $queryRaw: queryRaw,
          },
        },
      ],
    }).compile();
    service = module.get(BotAnalyticsService);
  });

  it('agrega por bot: envios, cliques, cliques por envio e top produtos, sem dados de outros usuários', async () => {
    sentRows = [{ botTemplateId: 'bot-1', n: 10 }];
    clickRows = [{ botTemplateId: 'bot-1', n: 25 }];
    topRows = [{ botTemplateId: 'bot-1', id: 'p1', name: 'Fone', clicks: 15 }];

    const res = await service.getBots('user-A', 'weekly');

    expect(res).toEqual({
      period: 'weekly',
      bots: [
        {
          botTemplateId: 'bot-1',
          name: 'Ofertas do dia',
          campaigns: 2,
          sent: 10,
          clicks: 25,
          clicksPerSent: 2.5,
          topProducts: [{ id: 'p1', name: 'Fone', clicks: 15 }],
        },
      ],
    });
    expect(JSON.stringify(res)).not.toMatch(/email|user-A/);
  });

  it('só campanhas com botTemplateId, do usuário do token, sem cliques de robô e dentro do período', async () => {
    await service.getBots('user-A', 'weekly');

    expect(groupBy.mock.calls[0][0].where).toEqual({
      userId: 'user-A',
      botTemplateId: { not: null },
    });
    expect(queryRaw).toHaveBeenCalledTimes(3);
    for (const call of queryRaw.mock.calls) {
      const { sql, values } = sqlOf(call);
      expect(sql).toContain('cm."botTemplateId" IS NOT NULL');
      expect(sql).toContain('cm."userId" = ?');
      expect(values[0]).toBe('user-A');
      expect(values.some((v) => v instanceof Date)).toBe(true);
    }
    const clickSql = queryRaw.mock.calls
      .map(sqlOf)
      .filter((q) => q.sql.includes('"isBot" = false'));
    expect(clickSql).toHaveLength(2);
  });

  it('monthly recua mais que weekly', async () => {
    await service.getBots('u', 'weekly');
    await service.getBots('u', 'monthly');
    const since = (i: number) =>
      (sqlOf(queryRaw.mock.calls[i]).values.find((v) => v instanceof Date) as Date).getTime();

    expect(since(5)).toBeLessThan(since(2));
  });

  it('clicksPerSent é null com 0 envios', async () => {
    clickRows = [{ botTemplateId: 'bot-1', n: 3 }];

    const { bots } = await service.getBots('user-A', 'weekly');

    expect(bots[0]).toMatchObject({ sent: 0, clicks: 3, clicksPerSent: null });
  });

  it('sem campanhas de bot devolve lista vazia', async () => {
    groupBy.mockResolvedValue([]);

    await expect(service.getBots('user-A', 'weekly')).resolves.toEqual({
      period: 'weekly',
      bots: [],
    });
    expect(botFindMany).not.toHaveBeenCalled();
  });

  describe('getBot', () => {
    it('filtra pelo bot pedido', async () => {
      const res = await service.getBot('user-A', 'bot-1', 'monthly');

      expect(res).toMatchObject({ period: 'monthly', botTemplateId: 'bot-1' });
      expect(groupBy.mock.calls[0][0].where).toEqual({ userId: 'user-A', botTemplateId: 'bot-1' });
      expect(sqlOf(queryRaw.mock.calls[0]).values).toContain('bot-1');
    });

    it('404 quando o usuário não tem campanha desse bot (não revela existência)', async () => {
      groupBy.mockResolvedValue([]);

      await expect(service.getBot('user-B', 'bot-1', 'weekly')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
