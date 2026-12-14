import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../shared/redis/redis.service';
import { ChatBudgetReservation, ChatGlobalBudget } from '../agent/chat-ports';
import { resolveGlobalDailyBudgetCents } from '../agent/chat-run-limits';
import { chatBudgetExhausted, chatUnavailable } from '../chat-errors';

const BUDGET_TTL_SECONDS = 2 * 24 * 60 * 60;

// KEYS[1] contador; ARGV: centavos, limite, TTL. 1 = reservou, 0 = estouraria o orçamento.
const RESERVE_SCRIPT = `
local spent = tonumber(redis.call('get', KEYS[1]) or '0')
if spent + tonumber(ARGV[1]) > tonumber(ARGV[2]) then return 0 end
redis.call('incrbyfloat', KEYS[1], ARGV[1])
redis.call('expire', KEYS[1], ARGV[3], 'NX')
return 1`;

/**
 * Orçamento global diário do chat em Redis (UTC). Só age se `CHAT_GLOBAL_DAILY_COST_CENTS` estiver definida.
 * Leitura e reserva que falham fecham (503); acertar o custo real é melhor esforço, para não derrubar uma resposta já entregue.
 */
@Injectable()
export class RedisChatGlobalBudget extends ChatGlobalBudget {
  private readonly logger = new Logger(RedisChatGlobalBudget.name);
  private readonly limitCents: number | undefined;

  constructor(
    private readonly redis: RedisService,
    config: ConfigService,
  ) {
    super();
    this.limitCents = resolveGlobalDailyBudgetCents(config);
  }

  private key(): string {
    return `chat:budget:${new Date(Date.now()).toISOString().slice(0, 10)}`;
  }

  async assertAvailable(): Promise<void> {
    if (this.limitCents === undefined) return;
    let spent: number;
    try {
      spent = Number((await this.redis.client.get(this.key())) ?? 0);
      if (!Number.isFinite(spent)) throw new Error('valor inválido');
    } catch (error) {
      this.logger.warn(`chat_budget_unreadable reason=${(error as Error).message}`);
      throw chatUnavailable();
    }
    if (spent >= this.limitCents) throw chatBudgetExhausted();
  }

  /**
   * Reserva atômica (Lua): lê, confere `gasto + cents <= limite` e soma na mesma operação, então dois usuários
   * não passam juntos pelo mesmo saldo. Sem limite configurado, devolve uma reserva vazia.
   */
  async reserve(cents: number): Promise<ChatBudgetReservation> {
    const limit = this.limitCents;
    if (limit === undefined || !(cents > 0)) return { settle: async () => undefined };
    const key = this.key();
    let reserved: number;
    try {
      reserved = Number(
        await this.redis.client.eval(
          RESERVE_SCRIPT,
          1,
          key,
          String(cents),
          String(limit),
          String(BUDGET_TTL_SECONDS),
        ),
      );
      if (!Number.isFinite(reserved)) throw new Error('valor inválido');
    } catch (error) {
      this.logger.warn(`chat_budget_reserve_failed reason=${(error as Error).message}`);
      throw chatUnavailable();
    }
    if (reserved === 0) throw chatBudgetExhausted();
    let settled = false;
    return {
      settle: async (actualCents: number) => {
        if (settled) return;
        settled = true;
        const delta = (actualCents > 0 ? actualCents : 0) - cents;
        if (delta === 0) return;
        try {
          await this.redis.client.incrbyfloat(key, delta);
        } catch (error) {
          // Fica o valor projetado reservado: o lado seguro para o custo.
          this.logger.warn(`chat_budget_settle_failed reason=${(error as Error).message}`);
        }
      },
    };
  }
}
