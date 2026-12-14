import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisService } from '../shared/redis/redis.service';
import { costUsd } from './ai-pricing';
import {
  AiAlert,
  AiMonitoringSummary,
  HealthSummary,
  ServiceStatus,
} from './interfaces/monitoring.interfaces';

const PING_TIMEOUT_MS = 1500;
const WARNING_PERCENT = 80;
const EXCEEDED_PERCENT = 100;
// shortcut: America/Sao_Paulo fixo em UTC-3 (o Brasil não tem horário de verão desde 2019); se voltar, usar lib de fuso.
const SP_UTC_OFFSET_HOURS = 3;

const round = (n: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

@Injectable()
export class AdminMonitoringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly config: ConfigService,
  ) {}

  async getAiSummary(now: Date = new Date()): Promise<AiMonitoringSummary> {
    // Mês corrente em São Paulo: o "agora" deslocado -3h lido em UTC dá ano/mês locais.
    const local = new Date(now.getTime() - SP_UTC_OFFSET_HOURS * 3_600_000);
    const year = local.getUTCFullYear();
    const monthIndex = local.getUTCMonth();
    const start = new Date(Date.UTC(year, monthIndex, 1, SP_UTC_OFFSET_HOURS));
    const end = new Date(Date.UTC(year, monthIndex + 1, 1, SP_UTC_OFFSET_HOURS));

    const rows = await this.prisma.aiUsage.groupBy({
      by: ['model'],
      where: { createdAt: { gte: start, lt: end } },
      _count: { _all: true },
      _sum: { promptTokens: true, outputTokens: true },
    });

    let calls = 0;
    let promptTokens = 0;
    let outputTokens = 0;
    let usd = 0;
    for (const r of rows) {
      const p = r._sum.promptTokens ?? 0;
      const o = r._sum.outputTokens ?? 0;
      calls += r._count._all;
      promptTokens += p;
      outputTokens += o;
      usd += costUsd(r.model, p, o);
    }

    const rate = this.config.get<number>('AI_USD_BRL_RATE', 5.5);
    const budgetBrl = this.config.get<number>('AI_MONTHLY_BUDGET_BRL', 50);
    const costBrl = usd * rate;
    const percent = (costBrl / budgetBrl) * 100;
    const alert: AiAlert =
      percent >= EXCEEDED_PERCENT ? 'exceeded' : percent >= WARNING_PERCENT ? 'warning' : 'ok';

    return {
      month: `${year}-${String(monthIndex + 1).padStart(2, '0')}`,
      calls,
      promptTokens,
      outputTokens,
      estimatedCostBrl: round(costBrl, 4),
      budgetBrl,
      usagePercent: round(percent, 2),
      alert,
    };
  }

  async getHealth(): Promise<HealthSummary> {
    const [database, redis] = await Promise.all([this.pingDatabase(), this.pingRedis()]);
    return {
      version: this.version(),
      uptimeSeconds: Math.floor(process.uptime()),
      database,
      redis,
    };
  }

  // Nunca repassa a mensagem de erro: só up/down.
  private async pingDatabase(): Promise<ServiceStatus> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), PING_TIMEOUT_MS);
      });
      await Promise.race([this.prisma.$queryRaw`SELECT 1`, timeout]);
      return 'up';
    } catch {
      return 'down';
    } finally {
      clearTimeout(timer);
    }
  }

  private async pingRedis(): Promise<ServiceStatus> {
    return (await this.redis.ping(PING_TIMEOUT_MS)) ? 'up' : 'down';
  }

  private version(): string {
    const sha = this.config.get<string>('GIT_SHA');
    if (sha) return sha;
    try {
      const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
        version?: string;
      };
      return pkg.version ?? 'unknown';
    } catch {
      return 'unknown';
    }
  }
}
