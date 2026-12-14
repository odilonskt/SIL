import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../shared/redis/redis.service';
import { ChatGlobalBudget } from '../agent/chat-ports';
import { resolveGlobalDailyBudgetCents } from '../agent/chat-run-limits';
import { chatBudgetExhausted, chatUnavailable } from '../chat-errors';

const BUDGET_TTL_SECONDS = 2 * 24 * 60 * 60;

/**
 * Orçamento global diário do chat em Redis (UTC). Só age se `CHAT_GLOBAL_DAILY_COST_CENTS` estiver definida.
 * Leitura que falha fecha (503); somar gasto é melhor esforço, para não derrubar uma resposta já entregue.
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

  async addSpend(cents: number): Promise<void> {
    if (this.limitCents === undefined || !(cents > 0)) return;
    try {
      const key = this.key();
      await this.redis.client
        .multi()
        .incrbyfloat(key, cents)
        .expire(key, BUDGET_TTL_SECONDS, 'NX')
        .exec();
    } catch (error) {
      this.logger.warn(`chat_budget_add_failed reason=${(error as Error).message}`);
    }
  }
}
