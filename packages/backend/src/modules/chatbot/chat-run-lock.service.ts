import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../shared/redis/redis.service';
import { CHAT_RUN_TIMEOUT_MS_CEILING } from './contract/chat-limits';
import { chatRunInProgress, chatUnavailable } from './chat-errors';

// Compara o dono antes de apagar: uma trava que expirou e foi retomada por outra execução não pode ser liberada por esta.
const RELEASE_SCRIPT =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

export interface ChatRunLock {
  release(): Promise<void>;
}

/**
 * Uma execução por (usuário, conversa) (BR-CHAT-006). `SET NX PX` com TTL = teto de tempo da execução, para a trava
 * não sobreviver a uma queda do processo. Redis fora nega (falha fechada, 503).
 */
@Injectable()
export class ChatRunLockService {
  private readonly logger = new Logger(ChatRunLockService.name);

  constructor(private readonly redis: RedisService) {}

  /** Lança 409 `CHAT_RUN_IN_PROGRESS` se já há execução. */
  async acquire(userId: string, conversationId: string): Promise<ChatRunLock> {
    const key = `chat:run:${userId}:${conversationId}`;
    const token = randomUUID();
    let acquired: boolean;
    try {
      // Margem de 5 s sobre o teto para a limpeza do `finally` nunca disputar com a expiração.
      acquired =
        (await this.redis.client.set(
          key,
          token,
          'PX',
          CHAT_RUN_TIMEOUT_MS_CEILING + 5000,
          'NX',
        )) === 'OK';
    } catch (error) {
      this.logger.warn(`chat_lock_unavailable reason=${(error as Error).message}`);
      throw chatUnavailable();
    }
    if (!acquired) throw chatRunInProgress();
    let released = false;
    return {
      release: async () => {
        if (released) return;
        released = true;
        try {
          await this.redis.client.eval(RELEASE_SCRIPT, 1, key, token);
        } catch (error) {
          // O TTL libera de qualquer forma.
          this.logger.warn(`chat_lock_release_failed reason=${(error as Error).message}`);
        }
      },
    };
  }
}
