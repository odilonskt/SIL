import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { RedisService } from '../../shared/redis/redis.service';
import { FUNNEL_MAX_DAYS, FunnelStep, lastDays } from '../domain/sales-funnel';

// shortcut: contadores só no Redis (sem persistência garantida; flush ou troca da instância zera o histórico).
// Levar para uma tabela quando o número decidir investimento.
const TTL_SECONDS = (FUNNEL_MAX_DAYS + 10) * 24 * 60 * 60;
const key = (step: FunnelStep, day: string) => `funnel:${step}:${day}`;

@Injectable()
export class SalesFunnelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /** Soma 1 no dia. Falha aberta: Redis fora do ar não vira erro na página de preços. */
  async track(step: FunnelStep, now = new Date()): Promise<void> {
    const [today] = lastDays(1, now);
    await this.redis.incrementCounter(key(step, today), TTL_SECONDS);
  }

  async summary(days: number, now = new Date()) {
    const period = lastDays(days, now);
    // Leitura direta (sem falha aberta): relatório com Redis fora é erro, não "zero visitas".
    const total = async (step: FunnelStep) =>
      (await this.redis.client.mget(period.map((day) => key(step, day)))).reduce(
        (sum, value) => sum + Number(value ?? 0),
        0,
      );
    const [pricingViews, subscribeClicks, rows] = await Promise.all([
      total('pricing_view'),
      total('subscribe_click'),
      this.prisma.payment.groupBy({
        by: ['status'],
        where: {
          kind: { in: ['PLAN', 'PUBLICATION_PACK'] },
          createdAt: { gte: new Date(`${period[0]}T00:00:00.000Z`) },
        },
        _count: { _all: true },
      }),
    ]);
    const count = (status: string) => rows.find((r) => r.status === status)?._count._all ?? 0;

    return {
      days,
      pricingViews,
      subscribeClicks,
      // Inclui os reembolsados, que não entram em nenhum dos quatro abaixo.
      checkoutsCreated: rows.reduce((sum, r) => sum + r._count._all, 0),
      paid: count('CONFIRMED'),
      pending: count('PENDING'),
      failed: count('FAILED'),
      expired: count('EXPIRED'),
    };
  }
}
