import { Injectable } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisService } from '../shared/redis/redis.service';

const HEALTH_CACHE_TTL_MS = 5000;
const REDIS_PING_TIMEOUT_MS = 1500;

type ServiceStatus = 'up' | 'down';

export interface HealthReport {
  status: 'ok' | 'degraded';
  timestamp: string;
  services: {
    api: ServiceStatus;
    database: ServiceStatus;
    redis: ServiceStatus;
  };
}

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  private cached?: { report: HealthReport; at: number };
  private inflight?: Promise<HealthReport>;

  // Cache de 5 s + sondagem compartilhada: limita query e conexão Redis por instância.
  check(): Promise<HealthReport> {
    if (this.cached && Date.now() - this.cached.at < HEALTH_CACHE_TTL_MS) {
      return Promise.resolve(this.cached.report);
    }
    this.inflight ??= this.probe()
      .then((report) => {
        this.cached = { report, at: Date.now() };
        return report;
      })
      .finally(() => {
        this.inflight = undefined;
      });
    return this.inflight;
  }

  private async probe(): Promise<HealthReport> {
    const [database, redis] = await Promise.all([this.checkDatabase(), this.checkRedis()]);

    const allUp = database === 'up' && redis === 'up';

    return {
      status: allUp ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      services: { api: 'up', database, redis },
    };
  }

  private async checkDatabase(): Promise<ServiceStatus> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return 'up';
    } catch {
      return 'down';
    }
  }

  // Cliente único e compartilhado (RedisService, sem fila offline): nada de abrir uma conexão por sondagem.
  private async checkRedis(): Promise<ServiceStatus> {
    return (await this.redis.ping(REDIS_PING_TIMEOUT_MS)) ? 'up' : 'down';
  }
}
