import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from './redis.service';

/** Redis falhou ao contar: quem chama deve NEGAR (falha fechada), nunca liberar. */
export class StrictCounterUnavailableError extends Error {
  constructor() {
    super('Contador Redis indisponível');
    this.name = 'StrictCounterUnavailableError';
  }
}

export interface StrictCounterWindow {
  key: string;
  ttlSeconds: number;
}

/**
 * Contador de janela fixa que FALHA FECHADO, ao contrário de `RedisService.incrementCounter` (falha aberto: erro vira 0).
 * Para tetos de custo e segurança, onde Redis fora tem que negar. Uma transação (MULTI) por chamada: INCR e
 * EXPIRE ... NX juntos, então nenhuma chave fica sem TTL.
 */
@Injectable()
export class StrictCounterService {
  private readonly logger = new Logger(StrictCounterService.name);

  constructor(private readonly redis: RedisService) {}

  /** Soma 1 em cada janela, de uma vez, e devolve os valores novos na mesma ordem. Lança `StrictCounterUnavailableError`. */
  async incrementAll(windows: readonly StrictCounterWindow[]): Promise<number[]> {
    try {
      const tx = this.redis.client.multi();
      for (const { key, ttlSeconds } of windows) tx.incr(key).expire(key, ttlSeconds, 'NX');
      const results = await tx.exec();
      if (!results) throw new Error('transação vazia');
      return windows.map((_, i) => {
        const [error, value] = results[i * 2] ?? [new Error('resultado ausente'), 0];
        if (error) throw error;
        const count = Number(value);
        if (!Number.isFinite(count)) throw new Error('valor inválido');
        return count;
      });
    } catch (error) {
      this.logger.warn(`Redis indisponível ao contar: ${(error as Error).message}`);
      throw new StrictCounterUnavailableError();
    }
  }

  /** Subtrai 1 (estorno). Melhor esforço: se falhar, o usuário fica cobrado a mais, o lado seguro para o custo. */
  async decrementAll(keys: readonly string[]): Promise<void> {
    try {
      const tx = this.redis.client.multi();
      for (const key of keys) tx.decr(key);
      await tx.exec();
    } catch (error) {
      this.logger.warn(`Redis indisponível ao estornar: ${(error as Error).message}`);
    }
  }
}
