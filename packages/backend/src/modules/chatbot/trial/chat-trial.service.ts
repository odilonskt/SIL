import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../../shared/redis/redis.service';
import { chatUnavailable } from '../chat-errors';

/** Marca de um teste único consumido por esta execução; `release` só vale se o modelo nunca foi chamado. */
export interface ChatTrialClaim {
  release(): Promise<void>;
}

/**
 * Teste único do chat (BR-CHAT-021): quem não tem assinatura válida roda o fluxo UMA vez. O contador é do servidor,
 * por `userId` da sessão, e a marcação é `SET NX` (atômica: de duas requisições simultâneas só uma marca). Falha
 * fechada: Redis fora nega (503), nunca libera um teste a mais. A fase 1 não migra schema, então a marca vive no Redis
 * sem TTL; se o Redis perder a chave (flush, eviction) o usuário ganha um teste a mais, o lado seguro para o produto,
 * e o custo de um teste continua preso aos tetos de BR-CHAT-009 e BR-CHAT-011. Não altera preço, plano nem cota.
 */
@Injectable()
export class ChatTrialService {
  private readonly logger = new Logger(ChatTrialService.name);

  constructor(private readonly redis: RedisService) {}

  private key(userId: string): string {
    return `chat:trial:used:${userId}`;
  }

  /** Tenta consumir o teste. `null` = já usado (inclusive pela outra requisição da corrida). */
  async claim(userId: string): Promise<ChatTrialClaim | null> {
    let ok: boolean;
    try {
      ok = (await this.redis.client.set(this.key(userId), new Date().toISOString(), 'NX')) === 'OK';
    } catch (error) {
      this.logger.warn(`Redis indisponível no teste único: ${(error as Error).message}`);
      throw chatUnavailable();
    }
    if (!ok) return null;
    let released = false;
    return {
      release: async () => {
        if (released) return;
        released = true;
        try {
          await this.redis.client.del(this.key(userId));
        } catch (error) {
          // Melhor esforço: se falhar, o teste fica consumido, o lado seguro para o custo.
          this.logger.warn(`Redis indisponível ao devolver o teste: ${(error as Error).message}`);
        }
      },
    };
  }

  async isUsed(userId: string): Promise<boolean> {
    try {
      return (await this.redis.client.exists(this.key(userId))) === 1;
    } catch (error) {
      this.logger.warn(`Redis indisponível no teste único: ${(error as Error).message}`);
      throw chatUnavailable();
    }
  }
}
