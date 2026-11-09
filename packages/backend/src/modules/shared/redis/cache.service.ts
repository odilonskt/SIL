import { Injectable } from '@nestjs/common';
import { RedisService } from './redis.service';

/**
 * Cache de leitura sobre o Redis (cache-aside). Regras:
 * - toda chave de dado de usuário deve conter o `userId` (nunca compartilhe entre usuários);
 * - sempre com TTL; use `invalidate` quando uma escrita precisa refletir na hora;
 * - Redis fora do ar não derruba a leitura: cai direto no `loader`.
 */
@Injectable()
export class CacheService {
  constructor(private readonly redis: RedisService) {}

  async remember<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
    const cached = await this.redis.getJson<T>(key);
    if (cached !== null) {
      return cached;
    }
    const value = await loader();
    // undefined não serializa e null é indistinguível de "ausente": não vale a pena cachear.
    if (value !== undefined && value !== null) {
      await this.redis.setJson(key, value, ttlSeconds);
    }
    return value;
  }

  invalidate(...keys: string[]): Promise<void> {
    return this.redis.deleteKeys(...keys);
  }
}
