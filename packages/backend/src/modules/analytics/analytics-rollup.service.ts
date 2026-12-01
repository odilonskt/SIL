import { Injectable } from '@nestjs/common';
import { Prisma, SocialPlatform } from '../../../generated/prisma/client';
import { PrismaService } from '../shared/prisma/prisma.service';

/** Janela recalculada a cada execução: cobre cliques que chegam atrasados e o dia corrente, ainda incompleto. */
export const DEFAULT_ROLLUP_DAYS = 3;
/** Backfill inicial (uma vez, com a tabela vazia). As linhas cruas seguem a retenção de dados (#41). */
export const BACKFILL_ROLLUP_DAYS = 90;
export const MAX_ROLLUP_DAYS = 400;

const DAY_MS = 24 * 60 * 60 * 1000;
const INSERT_CHUNK = 1000;

interface LinkClickAggregate {
  userId: string;
  affiliateLinkId: string;
  platform: SocialPlatform | null;
  clicks: number;
  uniqueClicks: number;
}

interface ChannelClickAggregate {
  userId: string;
  platform: SocialPlatform;
  clicks: number;
  uniqueClicks: number;
}

interface ChannelHourAggregate {
  userId: string;
  platform: SocialPlatform;
  hour: number;
  clicks: number;
}

interface ChannelPostAggregate {
  userId: string;
  platform: SocialPlatform;
  posts: number;
}

export interface RollupResult {
  days: number;
  linkRows: number;
  channelRows: number;
}

/** Meia-noite UTC do dia de `date` (o valor de uma coluna `@db.Date`). */
export function utcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Alimenta as tabelas de análise (#113 e #307): `AffiliateLinkClickDaily` (link x dia x canal) e
 * `ChannelPerformanceDaily` (usuário x dia x canal: posts enviados x cliques, com cliques por hora).
 *
 * Idempotente: cada dia é apagado e regravado numa única transação, então repetir o job (retry do BullMQ, duas
 * instâncias, backfill por cima) dá o mesmo resultado e nunca soma duas vezes. Dia = UTC, como o resto do analytics.
 * Robôs (`isBot`) ficam fora. Não lê nem grava `ip`/`userAgent` fora da contagem de IPs distintos.
 */
@Injectable()
export class AnalyticsRollupService {
  constructor(private readonly prisma: PrismaService) {}

  /** Recalcula os últimos `days` dias, do mais antigo ao dia de `now` (inclusive). */
  async rollup(days: number = DEFAULT_ROLLUP_DAYS, now: Date = new Date()): Promise<RollupResult> {
    const span = Number.isInteger(days)
      ? Math.min(Math.max(days, 1), MAX_ROLLUP_DAYS)
      : DEFAULT_ROLLUP_DAYS;
    const today = utcDay(now);

    const result: RollupResult = { days: span, linkRows: 0, channelRows: 0 };
    for (let offset = span - 1; offset >= 0; offset -= 1) {
      const day = new Date(today.getTime() - offset * DAY_MS);
      const { linkRows, channelRows } = await this.rollupDay(day);
      result.linkRows += linkRows;
      result.channelRows += channelRows;
    }
    return result;
  }

  private async rollupDay(day: Date): Promise<{ linkRows: number; channelRows: number }> {
    const start = day;
    const end = new Date(day.getTime() + DAY_MS);

    const [linkClicks, channelClicks, channelHours, channelPosts] = await Promise.all([
      this.prisma.$queryRaw<LinkClickAggregate[]>(Prisma.sql`
        SELECT l."userId" AS "userId", c."affiliateLinkId" AS "affiliateLinkId", c."platform"::text AS "platform",
               COUNT(*)::int AS "clicks", COUNT(DISTINCT c."ip")::int AS "uniqueClicks"
        FROM "AffiliateLinkClick" c
        JOIN "AffiliateLink" l ON l."id" = c."affiliateLinkId"
        WHERE c."isBot" = false AND c."createdAt" >= ${start} AND c."createdAt" < ${end}
        GROUP BY l."userId", c."affiliateLinkId", c."platform"`),
      this.prisma.$queryRaw<ChannelClickAggregate[]>(Prisma.sql`
        SELECT l."userId" AS "userId", c."platform"::text AS "platform",
               COUNT(*)::int AS "clicks", COUNT(DISTINCT c."ip")::int AS "uniqueClicks"
        FROM "AffiliateLinkClick" c
        JOIN "AffiliateLink" l ON l."id" = c."affiliateLinkId"
        WHERE c."isBot" = false AND c."platform" IS NOT NULL AND c."createdAt" >= ${start} AND c."createdAt" < ${end}
        GROUP BY l."userId", c."platform"`),
      this.prisma.$queryRaw<ChannelHourAggregate[]>(Prisma.sql`
        SELECT l."userId" AS "userId", c."platform"::text AS "platform",
               EXTRACT(HOUR FROM c."createdAt")::int AS "hour", COUNT(*)::int AS "clicks"
        FROM "AffiliateLinkClick" c
        JOIN "AffiliateLink" l ON l."id" = c."affiliateLinkId"
        WHERE c."isBot" = false AND c."platform" IS NOT NULL AND c."createdAt" >= ${start} AND c."createdAt" < ${end}
        GROUP BY l."userId", c."platform", EXTRACT(HOUR FROM c."createdAt")`),
      this.prisma.$queryRaw<ChannelPostAggregate[]>(Prisma.sql`
        SELECT p."userId" AS "userId", s."platform"::text AS "platform", COUNT(*)::int AS "posts"
        FROM "SalesPostTarget" t
        JOIN "SalesPost" p ON p."id" = t."salesPostId"
        JOIN "SocialConnection" s ON s."id" = t."connectionId"
        WHERE t."status" = 'SENT' AND t."sentAt" >= ${start} AND t."sentAt" < ${end}
        GROUP BY p."userId", s."platform"`),
    ]);

    const channels = new Map<
      string,
      {
        userId: string;
        platform: SocialPlatform;
        postsSent: number;
        clicks: number;
        uniqueClicks: number;
        clicksByHour: number[];
      }
    >();
    const channelEntry = (userId: string, platform: SocialPlatform) => {
      const key = `${userId}|${platform}`;
      let entry = channels.get(key);
      if (!entry) {
        entry = {
          userId,
          platform,
          postsSent: 0,
          clicks: 0,
          uniqueClicks: 0,
          clicksByHour: Array.from({ length: 24 }, () => 0),
        };
        channels.set(key, entry);
      }
      return entry;
    };
    for (const row of channelClicks) {
      const entry = channelEntry(row.userId, row.platform);
      entry.clicks = row.clicks;
      entry.uniqueClicks = row.uniqueClicks;
    }
    for (const row of channelHours) {
      channelEntry(row.userId, row.platform).clicksByHour[row.hour] = row.clicks;
    }
    for (const row of channelPosts) {
      channelEntry(row.userId, row.platform).postsSent = row.posts;
    }

    const linkData = linkClicks.map((row) => ({
      userId: row.userId,
      affiliateLinkId: row.affiliateLinkId,
      date: day,
      platform: row.platform,
      clicks: row.clicks,
      uniqueClicks: row.uniqueClicks,
    }));
    const channelData = [...channels.values()].map((entry) => ({ ...entry, date: day }));

    // Troca o dia inteiro de uma vez: quem lê vê o dia antigo até o commit, nunca um dia pela metade.
    await this.prisma.$transaction(async (tx) => {
      await tx.affiliateLinkClickDaily.deleteMany({ where: { date: day } });
      for (const part of chunk(linkData, INSERT_CHUNK)) {
        await tx.affiliateLinkClickDaily.createMany({ data: part });
      }
      await tx.channelPerformanceDaily.deleteMany({ where: { date: day } });
      for (const part of chunk(channelData, INSERT_CHUNK)) {
        await tx.channelPerformanceDaily.createMany({ data: part });
      }
    });

    return { linkRows: linkData.length, channelRows: channelData.length };
  }
}
