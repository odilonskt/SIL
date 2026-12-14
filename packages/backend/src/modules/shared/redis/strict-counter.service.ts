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
// Cobra uma vez por marcador: SET NX grava a chave do contador no marcador e só então soma. -1 = já cobrado.
const CHARGE_ONCE_SCRIPT = `
if redis.call('set', KEYS[1], KEYS[2], 'EX', ARGV[1], 'NX') then
  local n = redis.call('incr', KEYS[2])
  redis.call('expire', KEYS[2], ARGV[1], 'NX')
  return n
end
return -1`;
// Estorna uma vez: o marcador some junto com o decremento, então repetir não estorna de novo.
const REFUND_ONCE_SCRIPT = `
local counter = redis.call('get', KEYS[1])
if counter then
  redis.call('del', KEYS[1])
  redis.call('decr', counter)
  return 1
end
return 0`;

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

  /**
   * Cobrança idempotente por `marker` (ex.: id da ação): a primeira chamada soma 1 e devolve o valor novo; as
   * seguintes não somam e devolvem `null`. Atômico (Lua). Lança `StrictCounterUnavailableError`.
   */
  async chargeOnce(marker: string, window: StrictCounterWindow): Promise<number | null> {
    try {
      const value = Number(
        await this.redis.client.eval(
          CHARGE_ONCE_SCRIPT,
          2,
          marker,
          window.key,
          String(window.ttlSeconds),
        ),
      );
      if (!Number.isFinite(value)) throw new Error('valor inválido');
      return value === -1 ? null : value;
    } catch (error) {
      this.logger.warn(`Redis indisponível ao cobrar: ${(error as Error).message}`);
      throw new StrictCounterUnavailableError();
    }
  }

  /** Estorno da cobrança de `chargeOnce`, também idempotente. Melhor esforço como `decrementAll`. */
  async refundOnce(marker: string): Promise<void> {
    try {
      await this.redis.client.eval(REFUND_ONCE_SCRIPT, 1, marker);
    } catch (error) {
      this.logger.warn(`Redis indisponível ao estornar: ${(error as Error).message}`);
    }
  }
}
