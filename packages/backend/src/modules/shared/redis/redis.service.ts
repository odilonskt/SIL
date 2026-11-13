import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  /** Cliente cru: quem precisa falhar fechado (limites de segurança) trata o erro por conta própria. */
  readonly client: Redis;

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

  /** Libera uma chave reservada por `claimOnce` (ex.: o processamento falhou e a reentrega deve valer). Falha aberta. */
  async release(key: string): Promise<void> {
    try {
      await this.client.del(key);
    } catch (error) {
      this.logger.warn(`Redis indisponível ao liberar chave: ${(error as Error).message}`);
    }
  }

  /** Valor atual de um contador (0 se não existe). Falha aberta: erro vira 0. */
  async getCounter(key: string): Promise<number> {
    try {
      return Number((await this.client.get(key)) ?? 0) || 0;
    } catch (error) {
      this.logger.warn(`Redis indisponível ao ler contador: ${(error as Error).message}`);
      return 0;
    }
  }

  /**
   * Soma 1 ao contador com janela fixa. INCR e EXPIRE ... NX vão na mesma transação (MULTI): o TTL é definido
   * só se a chave ainda não tem um e nunca fica de fora, então um contador não vira banimento eterno se o
   * processo cair entre os dois comandos. Falha aberta: erro vira 0.
   */
  async incrementCounter(key: string, ttlSeconds: number): Promise<number> {
    try {
      const results = await this.client.multi().incr(key).expire(key, ttlSeconds, 'NX').exec();
      const [error, count] = results?.[0] ?? [new Error('transação vazia'), 0];
      if (error) throw error;
      return Number(count) || 0;
    } catch (error) {
      this.logger.warn(`Redis indisponível ao somar contador: ${(error as Error).message}`);
      return 0;
    }
  }

  /** Lê um JSON do cache. Falha aberta: erro, ausência ou JSON inválido viram null (cai no loader). */
  async getJson<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.client.get(key);
      return raw === null ? null : (JSON.parse(raw) as T);
    } catch (error) {
      this.logger.warn(`Redis indisponível ao ler cache: ${(error as Error).message}`);
      return null;
    }
  }

  /** Grava um JSON com TTL. Falha aberta: erro só é logado, o dado segue vindo do banco. */
  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    try {
      await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch (error) {
      this.logger.warn(`Redis indisponível ao gravar cache: ${(error as Error).message}`);
    }
  }

  /** Remove chaves do cache (invalidação). Falha aberta. */
  async deleteKeys(...keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    try {
      await this.client.del(...keys);
    } catch (error) {
      this.logger.warn(`Redis indisponível ao invalidar cache: ${(error as Error).message}`);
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
