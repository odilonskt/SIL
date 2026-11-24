import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ChannelAnalyticsPeriod } from './dto/channel-analytics-query.dto';
import { periodStart } from './channel-analytics.util';

export const TOP_PRODUCTS_PER_BOT = 3;

interface CountRow {
  botTemplateId: string;
  n: number;
}
interface TopProductRow {
  botTemplateId: string;
  id: string;
  name: string;
  clicks: number;
}

/**
 * Análise por bot pronto (#581). Tudo escopado por `Campaign.userId` (JWT), só campanhas com `botTemplateId`.
 * Atribuição: clique -> SalesPostTarget -> SalesPost -> Campaign; clique sem `salesPostTargetId` fica de fora.
 * `sent` = destinos `SENT` com `sentAt` no período; `clicks` = cliques não-robô com `createdAt` no período.
 * Cada métrica é uma consulta agregada para todos os bots (sem N+1).
 */
@Injectable()
export class BotAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getBots(userId: string, period: ChannelAnalyticsPeriod) {
    return { period, bots: await this.compute(userId, period) };
  }

  async getBot(userId: string, botTemplateId: string, period: ChannelAnalyticsPeriod) {
    const [bot] = await this.compute(userId, period, botTemplateId);
    if (!bot) throw new NotFoundException('Bot não encontrado');
    return { period, ...bot };
  }

  private async compute(userId: string, period: ChannelAnalyticsPeriod, botTemplateId?: string) {
    const since = periodStart(period);
    const onlyBot = botTemplateId
      ? Prisma.sql`AND cm."botTemplateId" = ${botTemplateId}`
      : Prisma.empty;

    const [campaigns, sent, clicks, top] = await Promise.all([
      this.prisma.campaign.groupBy({
        by: ['botTemplateId'],
        where: { userId, botTemplateId: botTemplateId ?? { not: null } },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<CountRow[]>(Prisma.sql`
        SELECT cm."botTemplateId" AS "botTemplateId", COUNT(*)::int AS "n"
        FROM "SalesPostTarget" t
        JOIN "SalesPost" p ON p."id" = t."salesPostId"
        JOIN "Campaign" cm ON cm."id" = p."campaignId"
        WHERE cm."userId" = ${userId} AND cm."botTemplateId" IS NOT NULL ${onlyBot}
          AND t."status" = 'SENT' AND t."sentAt" >= ${since}
        GROUP BY cm."botTemplateId"`),
      this.prisma.$queryRaw<CountRow[]>(Prisma.sql`
        SELECT cm."botTemplateId" AS "botTemplateId", COUNT(*)::int AS "n"
        FROM "AffiliateLinkClick" c
        JOIN "SalesPostTarget" t ON t."id" = c."salesPostTargetId"
        JOIN "SalesPost" p ON p."id" = t."salesPostId"
        JOIN "Campaign" cm ON cm."id" = p."campaignId"
        WHERE cm."userId" = ${userId} AND cm."botTemplateId" IS NOT NULL ${onlyBot}
          AND c."isBot" = false AND c."createdAt" >= ${since}
        GROUP BY cm."botTemplateId"`),
      this.prisma.$queryRaw<TopProductRow[]>(Prisma.sql`
        SELECT r."botTemplateId", r."id", r."name", r."clicks" FROM (
          SELECT cm."botTemplateId" AS "botTemplateId", pr."id" AS "id", pr."name" AS "name",
                 COUNT(*)::int AS "clicks",
                 ROW_NUMBER() OVER (PARTITION BY cm."botTemplateId" ORDER BY COUNT(*) DESC, pr."id") AS "rn"
          FROM "AffiliateLinkClick" c
          JOIN "SalesPostTarget" t ON t."id" = c."salesPostTargetId"
          JOIN "SalesPost" p ON p."id" = t."salesPostId"
          JOIN "Campaign" cm ON cm."id" = p."campaignId"
          JOIN "AffiliateLink" l ON l."id" = c."affiliateLinkId" AND l."userId" = cm."userId"
          JOIN "Product" pr ON pr."id" = l."productId"
          WHERE cm."userId" = ${userId} AND cm."botTemplateId" IS NOT NULL ${onlyBot}
            AND c."isBot" = false AND c."createdAt" >= ${since}
          GROUP BY cm."botTemplateId", pr."id", pr."name"
        ) r
        WHERE r."rn" <= ${TOP_PRODUCTS_PER_BOT}
        ORDER BY r."botTemplateId", r."rn"`),
    ]);

    const ids = campaigns.flatMap((c) => (c.botTemplateId ? [c.botTemplateId] : []));
    if (ids.length === 0) return [];

    const templates = await this.prisma.botTemplate.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    const names = new Map(templates.map((t) => [t.id, t.name]));
    const toMap = (rows: CountRow[]) => new Map(rows.map((r) => [r.botTemplateId, r.n]));
    const sentBy = toMap(sent);
    const clicksBy = toMap(clicks);

    return campaigns
      .flatMap((c) => (c.botTemplateId && names.has(c.botTemplateId) ? [c] : []))
      .map((c) => {
        const id = c.botTemplateId as string;
        const sentCount = sentBy.get(id) ?? 0;
        const clickCount = clicksBy.get(id) ?? 0;
        return {
          botTemplateId: id,
          name: names.get(id) as string,
          campaigns: c._count._all,
          sent: sentCount,
          clicks: clickCount,
          // Não é CTR: não há impressões. Cliques por envio; sem envio, null.
          clicksPerSent: sentCount > 0 ? clickCount / sentCount : null,
          topProducts: top
            .filter((r) => r.botTemplateId === id)
            .map(({ id: productId, name, clicks: n }) => ({ id: productId, name, clicks: n })),
        };
      })
      .sort((a, b) => b.clicks - a.clicks || a.name.localeCompare(b.name));
  }
}
