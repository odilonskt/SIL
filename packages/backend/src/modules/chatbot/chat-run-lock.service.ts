import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../shared/redis/redis.service';
import { CHAT_RUN_TIMEOUT_MS_CEILING } from './contract/chat-limits';
import { chatRunInProgress, chatUnavailable } from './chat-errors';

// Compara o dono antes de apagar: uma trava que expirou e foi retomada por outra execução não pode ser liberada por esta.
const RELEASE_SCRIPT =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

// Renova só se a trava ainda é nossa (uma lease que expirou e foi retomada por outra execução não é prolongada).
const RENEW_SCRIPT =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end";

/** Lease curta renovada em segundo plano: uma queda do processo libera a conversa em até `LEASE_MS`. */
export const CHAT_RUN_LOCK_LEASE_MS = 15_000;
/** Teto de pose: preparo + execução (teto do agente) + persistência. Depois disso a lease deixa de ser renovada. */
export const CHAT_RUN_LOCK_MAX_HOLD_MS = CHAT_RUN_TIMEOUT_MS_CEILING + 30_000;
/** Prazo de cada comando Redis da trava: o cliente compartilhado não limita comando em socket aberto. */
export const CHAT_RUN_LOCK_COMMAND_TIMEOUT_MS = 2_000;

export interface ChatRunLock {
  release(): Promise<void>;
}

/** Rejeita se o comando passar do prazo; o comando pendente é abandonado (o TTL cobre o que ficar no Redis). */
function bounded<T>(command: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), CHAT_RUN_LOCK_COMMAND_TIMEOUT_MS);
  });
  return Promise.race([command, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Uma execução por (usuário, conversa) (BR-CHAT-006). `SET NX PX` com lease curta, renovada enquanto a execução
 * vive (preparo, agente e persistência) e que expira sozinha se o processo cair. Redis fora ou mudo nega (falha
 * fechada, 503); soltar é melhor esforço e nunca passa de `CHAT_RUN_LOCK_COMMAND_TIMEOUT_MS`.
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
      acquired =
        (await bounded(this.redis.client.set(key, token, 'PX', CHAT_RUN_LOCK_LEASE_MS, 'NX'))) ===
        'OK';
    } catch (error) {
      this.logger.warn(`chat_lock_unavailable reason=${(error as Error).message}`);
      throw chatUnavailable();
    }
    if (!acquired) throw chatRunInProgress();

    const startedAt = Date.now();
    const heartbeat = setInterval(() => {
      if (Date.now() - startedAt >= CHAT_RUN_LOCK_MAX_HOLD_MS) {
        clearInterval(heartbeat);
        return;
      }
      bounded(
        this.redis.client.eval(RENEW_SCRIPT, 1, key, token, String(CHAT_RUN_LOCK_LEASE_MS)),
      ).catch((error: Error) => {
        // Próxima batida tenta de novo; se passar da lease, a trava expira (lado seguro para a queda).
        this.logger.warn(`chat_lock_renew_failed reason=${error.message}`);
      });
    }, CHAT_RUN_LOCK_LEASE_MS / 3);
    heartbeat.unref();

    let released = false;
    return {
      release: async () => {
        if (released) return;
        released = true;
        clearInterval(heartbeat);
        try {
          await bounded(this.redis.client.eval(RELEASE_SCRIPT, 1, key, token));
        } catch (error) {
          // O TTL libera de qualquer forma.
          this.logger.warn(`chat_lock_release_failed reason=${(error as Error).message}`);
        }
      },
    };
  }
}
