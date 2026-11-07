import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;

  constructor(config: ConfigService) {
    this.client = new Redis(config.get<string>('REDIS_URL') || 'redis://localhost:6379', {
      // Falha rápida: com Redis fora, claimOnce não pode travar a requisição pública.
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
    });
    // Sem listener, o ioredis loga "Unhandled error event" a cada tentativa.
    this.client.on('error', () => undefined);
  }

  /** true se esta chamada reservou a chave; false se já estava reservada. Falha aberta: erro vira true. */
  async claimOnce(key: string, ttlSeconds: number): Promise<boolean> {
    try {
      return (await this.client.set(key, '1', 'EX', ttlSeconds, 'NX')) === 'OK';
    } catch (error) {
      this.logger.warn(`Redis indisponível no dedupe: ${(error as Error).message}`);
      return true;
    }
  }

  /** true se o Redis respondeu PONG dentro de `timeoutMs`; nunca lança (erro ou timeout viram false). */
  async ping(timeoutMs = 1500): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      });
      return (await Promise.race([this.client.ping(), timeout])) === 'PONG';
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async onModuleDestroy() {
    await this.client.quit().catch(() => this.client.disconnect());
  }
}
