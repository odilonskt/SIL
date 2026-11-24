import { Injectable } from '@nestjs/common';
import { SocialPlatform } from '../../../generated/prisma/client';
import { PrismaService } from '../shared/prisma/prisma.service';
import { MIN_SAMPLE } from './channel-analytics.util';
import { utcDay } from './analytics-rollup.service';
import { DEFAULT_PERFORMANCE_DAYS } from './dto/channel-performance-query.dto';

/** Mínimo de dias com atividade no canal para devolver o coeficiente (correlação com poucos pontos engana). */
export const MIN_CORRELATION_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;
// Teto defensivo: no máximo 90 dias x todas as plataformas por usuário.
const MAX_ROWS = 5_000;

/** Pearson entre duas séries do mesmo tamanho; `null` se alguma não varia (a conta dividiria por zero). */
export function pearson(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n < 2 || n !== ys.length) return null;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }
  if (varX === 0 || varY === 0) return null;
  return Math.round((cov / Math.sqrt(varX * varY)) * 1000) / 1000;
}

/**
 * Lê a tabela de correlação `ChannelPerformanceDaily` (alimentada por `AnalyticsRollupService`) sem tocar nos cliques
 * crus. Tudo escopado por `userId`. Dias UTC; o dia corrente pode estar incompleto até o próximo rollup (de hora em hora).
 *
 * Correlação é de séries diárias, não causa: mede se dias com mais posts enviados num canal tiveram mais cliques nesse
 * canal. Só entram dias em que o canal teve post ou clique (dia sem nenhum dos dois não tem linha). Abaixo de
 * `MIN_CORRELATION_DAYS` dias (ou `MIN_SAMPLE` cliques, no horário) a resposta traz só `sufficient: false` e `n`.
 * `uniqueClicks` é a soma dos IPs distintos de cada dia: o mesmo IP em dois dias conta duas vezes.
 */
@Injectable()
export class ChannelPerformanceService {
  constructor(private readonly prisma: PrismaService) {}

  async getChannelPerformance(
    userId: string,
    days: number = DEFAULT_PERFORMANCE_DAYS,
    now: Date = new Date(),
  ) {
    const from = new Date(utcDay(now).getTime() - (days - 1) * DAY_MS);
    const rows = await this.prisma.channelPerformanceDaily.findMany({
      where: { userId, date: { gte: from } },
      orderBy: [{ platform: 'asc' }, { date: 'asc' }],
      take: MAX_ROWS,
    });

    const byPlatform = new Map<SocialPlatform, typeof rows>();
    for (const row of rows) {
      byPlatform.set(row.platform, [...(byPlatform.get(row.platform) ?? []), row]);
    }

    const channels = [...byPlatform.entries()].map(([platform, items]) => {
      const postsSent = items.reduce((sum, r) => sum + r.postsSent, 0);
      const clicks = items.reduce((sum, r) => sum + r.clicks, 0);
      const uniqueClicks = items.reduce((sum, r) => sum + r.uniqueClicks, 0);

      const activeDays = items.length;
      const sufficientDays = activeDays >= MIN_CORRELATION_DAYS;
      const coefficient = sufficientDays
        ? pearson(
            items.map((r) => r.postsSent),
            items.map((r) => r.clicks),
          )
        : null;

      const hourly = Array.from({ length: 24 }, () => 0);
      for (const item of items) {
        item.clicksByHour.forEach((value, hour) => {
          if (hour < 24) hourly[hour] += value;
        });
      }
      const sufficientClicks = clicks >= MIN_SAMPLE;

      return {
        platform,
        activeDays,
        postsSent,
        clicks,
        uniqueClicks,
        postsVsClicks: sufficientDays
          ? { sufficient: true, n: activeDays, coefficient }
          : { sufficient: false, n: activeDays },
        hourOfDay: sufficientClicks
          ? {
              sufficient: true,
              n: clicks,
              series: hourly.map((value, hour) => ({ hour, clicks: value })),
            }
          : { sufficient: false, n: clicks },
      };
    });

    channels.sort((a, b) => b.clicks - a.clicks || a.platform.localeCompare(b.platform));
    return {
      days,
      timezone: 'UTC',
      source: 'rollup',
      truncated: rows.length >= MAX_ROWS,
      channels,
    };
  }
}
