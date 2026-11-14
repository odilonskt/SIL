import { Injectable } from '@nestjs/common';
import { SocialPlatform } from '../../../generated/prisma/client';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ChannelAnalyticsPeriod } from './dto/channel-analytics-query.dto';
import {
  classifyBrowser,
  classifyDevice,
  DeviceKind,
  MAX_CLICK_ROWS,
  MIN_SAMPLE,
  periodStart,
} from './channel-analytics.util';

interface ClickRow {
  createdAt: Date;
  platform: SocialPlatform | null;
  userAgent: string | null;
}

/** Ordem estável por nome do canal, com "sem origem" (null) sempre por último. */
function comparePlatform(a: SocialPlatform | null, b: SocialPlatform | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

interface ClickWindow {
  rows: ClickRow[];
  truncated: boolean;
}

/**
 * Analytics por canal (#307). Toda consulta filtra pelo dono do link (`affiliateLink.userId`) e ignora robôs.
 * Datas e horas em UTC: o usuário não tem fuso gravado, então a resposta diz `timezone: 'UTC'` em vez de chutar um.
 * Agrega em TypeScript sobre `findMany` com teto (`MAX_CLICK_ROWS`); acima dele a resposta marca `truncated`.
 */
@Injectable()
export class ChannelAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  private async loadClicks(userId: string, period: ChannelAnalyticsPeriod): Promise<ClickWindow> {
    const rows = await this.prisma.affiliateLinkClick.findMany({
      where: {
        affiliateLink: { userId },
        isBot: false,
        createdAt: { gte: periodStart(period) },
      },
      select: { createdAt: true, platform: true, userAgent: true },
      orderBy: { createdAt: 'desc' },
      take: MAX_CLICK_ROWS + 1,
    });
    const truncated = rows.length > MAX_CLICK_ROWS;
    return { rows: truncated ? rows.slice(0, MAX_CLICK_ROWS) : rows, truncated };
  }

  /** Cliques por dia (UTC) e canal; `platform: null` = "sem origem". */
  async getChannels(userId: string, period: ChannelAnalyticsPeriod) {
    const { rows, truncated } = await this.loadClicks(userId, period);

    const buckets = new Map<
      string,
      { bucket: string; platform: SocialPlatform | null; clicks: number }
    >();
    for (const row of rows) {
      const bucket = `${row.createdAt.toISOString().slice(0, 10)}T00:00:00.000Z`;
      const key = `${bucket}|${row.platform ?? ''}`;
      const entry = buckets.get(key) ?? { bucket, platform: row.platform, clicks: 0 };
      entry.clicks += 1;
      buckets.set(key, entry);
    }

    const series = [...buckets.values()].sort(
      (a, b) => a.bucket.localeCompare(b.bucket) || comparePlatform(a.platform, b.platform),
    );
    return { period, timezone: 'UTC', total: rows.length, truncated, series };
  }

  /** Público agregado (dispositivo e navegador). Nunca devolve ip, userAgent cru ou id de clique. */
  async getAudience(userId: string, period: ChannelAnalyticsPeriod) {
    const { rows, truncated } = await this.loadClicks(userId, period);

    const devices: Record<DeviceKind, number> = { mobile: 0, desktop: 0, tablet: 0, other: 0 };
    const browsers: Record<string, number> = {};
    for (const row of rows) {
      devices[classifyDevice(row.userAgent)] += 1;
      const browser = classifyBrowser(row.userAgent);
      browsers[browser] = (browsers[browser] ?? 0) + 1;
    }
    return { period, n: rows.length, truncated, devices, browsers };
  }

  /**
   * Distribuição (não regressão) de cliques por hora do dia e por canal, sempre com `n`. Abaixo de `MIN_SAMPLE`:
   * `sufficient: false` e sem `series`, para o front não desenhar tendência em amostra pequena.
   */
  async getCorrelations(userId: string, period: ChannelAnalyticsPeriod) {
    const { rows, truncated } = await this.loadClicks(userId, period);
    const n = rows.length;
    const sufficient = n >= MIN_SAMPLE;

    const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, clicks: 0 }));
    const perChannel = new Map<SocialPlatform | null, number>();
    for (const row of rows) {
      hourly[row.createdAt.getUTCHours()].clicks += 1;
      perChannel.set(row.platform, (perChannel.get(row.platform) ?? 0) + 1);
    }

    const channelSeries = [...perChannel.entries()]
      .map(([platform, clicks]) => ({ platform, clicks }))
      .sort((a, b) => b.clicks - a.clicks || comparePlatform(a.platform, b.platform));

    return {
      period,
      timezone: 'UTC',
      truncated,
      hourOfDay: sufficient ? { sufficient, n, series: hourly } : { sufficient, n },
      channel: sufficient ? { sufficient, n, series: channelSeries } : { sufficient, n },
    };
  }
}
