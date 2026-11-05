import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { PrismaService } from '../shared/prisma/prisma.service';

const HEALTH_CACHE_TTL_MS = 5000;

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
    private readonly configService: ConfigService,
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

  private async checkRedis(): Promise<ServiceStatus> {
    const url = this.configService.get<string>('REDIS_URL') || 'redis://localhost:6379';

    // Cliente isolado e efêmero só pra este ping, com timeout curto e sem
    // fila offline — nunca reaproveita a conexão do BullMQ/rate limit, e
    // nunca fica preso esperando reconexão.
    const client = new Redis(url, {
      connectTimeout: 1500,
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      enableOfflineQueue: false,
    });

    try {
      await client.connect();
      await client.ping();
      return 'up';
    } catch {
      return 'down';
    } finally {
      client.disconnect();
    }
  }
}
