import { Test } from '@nestjs/testing';
import { ChannelAnalyticsService } from './channel-analytics.service';
import { MAX_CLICK_ROWS, MIN_SAMPLE } from './channel-analytics.util';
import { PrismaService } from '../shared/prisma/prisma.service';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const WIN_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

type Row = { createdAt: Date; platform: string | null; userAgent: string | null };
const click = (
  iso: string,
  platform: string | null = null,
  userAgent: string | null = null,
): Row => ({
  createdAt: new Date(iso),
  platform,
  userAgent,
});
const many = (n: number, iso = '2026-11-12T10:00:00.000Z'): Row[] =>
  Array.from({ length: n }, () => click(iso, 'TELEGRAM', WIN_CHROME));

describe('ChannelAnalyticsService', () => {
  let service: ChannelAnalyticsService;
  let findMany: jest.Mock;

  beforeEach(async () => {
    findMany = jest.fn().mockResolvedValue([]);
    const module = await Test.createTestingModule({
      providers: [
        ChannelAnalyticsService,
        { provide: PrismaService, useValue: { affiliateLinkClick: { findMany } } },
      ],
    }).compile();
    service = module.get(ChannelAnalyticsService);
  });

  describe('escopo', () => {
    it.each(['getChannels', 'getAudience', 'getCorrelations'] as const)(
      '%s filtra pelo dono, exclui robôs e limita ao período',
      async (method) => {
        await service[method]('user-A', 'weekly');

        const arg = findMany.mock.calls[0][0];
        expect(arg.where.affiliateLink).toEqual({ userId: 'user-A' });
        expect(arg.where.isBot).toBe(false);
        expect(arg.where.createdAt.gte).toBeInstanceOf(Date);
        expect(arg.select).toEqual({ createdAt: true, platform: true, userAgent: true });
      },
    );

    it('monthly recua mais que weekly', async () => {
      await service.getChannels('u', 'weekly');
      await service.getChannels('u', 'monthly');

      const [weekly, monthly] = findMany.mock.calls.map((c) => c[0].where.createdAt.gte.getTime());
      expect(monthly).toBeLessThan(weekly);
    });
  });

  describe('getChannels', () => {
    it('sem cliques: total 0 e series vazia', async () => {
      await expect(service.getChannels('u', 'weekly')).resolves.toEqual({
        period: 'weekly',
        timezone: 'UTC',
        total: 0,
        truncated: false,
        series: [],
      });
    });

    it('soma por dia UTC e canal, "sem origem" = null, ordenado por dia e canal', async () => {
      findMany.mockResolvedValue([
        click('2026-11-13T23:59:00.000Z', 'DISCORD'),
        click('2026-11-12T01:00:00.000Z', 'TELEGRAM'),
        click('2026-11-12T22:00:00.000Z', 'TELEGRAM'),
        click('2026-11-12T08:00:00.000Z', null),
        click('2026-11-12T09:00:00.000Z', 'DISCORD'),
      ]);

      const result = await service.getChannels('u', 'weekly');

      expect(result.total).toBe(5);
      expect(result.series).toEqual([
        { bucket: '2026-11-12T00:00:00.000Z', platform: 'DISCORD', clicks: 1 },
        { bucket: '2026-11-12T00:00:00.000Z', platform: 'TELEGRAM', clicks: 2 },
        { bucket: '2026-11-12T00:00:00.000Z', platform: null, clicks: 1 },
        { bucket: '2026-11-13T00:00:00.000Z', platform: 'DISCORD', clicks: 1 },
      ]);
    });

    it('acima do teto: corta, avisa truncated e total = teto', async () => {
      findMany.mockResolvedValue(many(MAX_CLICK_ROWS + 1));

      const result = await service.getChannels('u', 'monthly');

      expect(result.truncated).toBe(true);
      expect(result.total).toBe(MAX_CLICK_ROWS);
    });
  });

  describe('getAudience', () => {
    it('agrega dispositivo e navegador e não vaza ip, userAgent nem id', async () => {
      findMany.mockResolvedValue([
        click('2026-11-12T10:00:00.000Z', null, IPHONE),
        click('2026-11-12T10:00:00.000Z', null, WIN_CHROME),
        click('2026-11-12T10:00:00.000Z', null, WIN_CHROME),
        click('2026-11-12T10:00:00.000Z', null, null),
      ]);

      const result = await service.getAudience('u', 'weekly');

      expect(result).toEqual({
        period: 'weekly',
        n: 4,
        truncated: false,
        devices: { mobile: 1, desktop: 2, tablet: 0, other: 1 },
        browsers: { Safari: 1, Chrome: 2, Other: 1 },
      });
      const text = JSON.stringify(result);
      expect(text).not.toMatch(/Mozilla|ip"|userAgent|"id"/);
      expect(findMany.mock.calls[0][0].select).not.toHaveProperty('ip');
    });

    it('sem cliques: tudo zerado', async () => {
      const result = await service.getAudience('u', 'weekly');
      expect(result.n).toBe(0);
      expect(result.devices).toEqual({ mobile: 0, desktop: 0, tablet: 0, other: 0 });
      expect(result.browsers).toEqual({});
    });
  });

  describe('getCorrelations', () => {
    it(`com ${MIN_SAMPLE - 1} cliques: sufficient false, n e nenhuma series`, async () => {
      findMany.mockResolvedValue(many(MIN_SAMPLE - 1));

      const result = await service.getCorrelations('u', 'weekly');

      expect(result.hourOfDay).toEqual({ sufficient: false, n: MIN_SAMPLE - 1 });
      expect(result.channel).toEqual({ sufficient: false, n: MIN_SAMPLE - 1 });
      expect(result.hourOfDay).not.toHaveProperty('series');
      expect(result.channel).not.toHaveProperty('series');
    });

    it(`com ${MIN_SAMPLE} cliques: distribuição por hora UTC (24 posições) e por canal`, async () => {
      findMany.mockResolvedValue([
        ...many(20, '2026-11-12T10:15:00.000Z'),
        ...Array.from({ length: 6 }, () => click('2026-11-12T23:30:00.000Z', 'DISCORD')),
        ...Array.from({ length: 4 }, () => click('2026-11-12T00:05:00.000Z', null)),
      ]);

      const result = await service.getCorrelations('u', 'weekly');

      expect(result.hourOfDay.sufficient).toBe(true);
      expect(result.hourOfDay.n).toBe(30);
      expect(result.hourOfDay.series).toHaveLength(24);
      expect(result.hourOfDay.series?.[10]).toEqual({ hour: 10, clicks: 20 });
      expect(result.hourOfDay.series?.[23]).toEqual({ hour: 23, clicks: 6 });
      expect(result.hourOfDay.series?.[0]).toEqual({ hour: 0, clicks: 4 });
      expect(result.channel.series).toEqual([
        { platform: 'TELEGRAM', clicks: 20 },
        { platform: 'DISCORD', clicks: 6 },
        { platform: null, clicks: 4 },
      ]);
      expect(result.timezone).toBe('UTC');
    });
  });
});
