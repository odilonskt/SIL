import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  StrictCounterService,
  StrictCounterUnavailableError,
} from '../../shared/redis/strict-counter.service';
import {
  CHAT_USER_MAX_PER_DAY_CEILING,
  CHAT_USER_MAX_PER_MINUTE_CEILING,
} from '../contract/chat-limits';
import { chatQuotaExceeded, chatUnavailable } from '../chat-errors';

const MINUTE_TTL_SECONDS = 120;
const DAY_TTL_SECONDS = 25 * 60 * 60;

/** Cobrança feita no início da execução; `refund` devolve só se ela falhou antes de chamar o modelo. */
export interface ChatQuotaTicket {
  refund(): Promise<void>;
}

function lowerOnly(value: unknown, ceiling: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value < ceiling
    ? value
    : ceiling;
}

/**
 * Teto técnico por usuário, por minuto e por dia (BR-CHAT-011), em contador Redis que falha fechado: Redis fora
 * nega (503). Mensagem recusada não conta. Env só baixa os tetos; o hook de plano (BR-CHAT-008, aberta) ainda não
 * existe, então vale só o teto técnico.
 */
@Injectable()
export class ChatUserQuotaService {
  private readonly perMinute: number;
  private readonly perDay: number;

  constructor(
    private readonly counter: StrictCounterService,
    config: ConfigService,
  ) {
    this.perMinute = lowerOnly(
      config.get<unknown>('CHAT_USER_MAX_PER_MINUTE'),
      CHAT_USER_MAX_PER_MINUTE_CEILING,
    );
    this.perDay = lowerOnly(
      config.get<unknown>('CHAT_USER_MAX_PER_DAY'),
      CHAT_USER_MAX_PER_DAY_CEILING,
    );
  }

  async charge(userId: string): Promise<ChatQuotaTicket> {
    const now = Date.now();
    const minuteKey = `chat:quota:min:${userId}:${Math.floor(now / 60_000)}`;
    const dayKey = `chat:quota:day:${userId}:${new Date(now).toISOString().slice(0, 10)}`;
    let minute: number;
    let day: number;
    try {
      [minute, day] = await this.counter.incrementAll([
        { key: minuteKey, ttlSeconds: MINUTE_TTL_SECONDS },
        { key: dayKey, ttlSeconds: DAY_TTL_SECONDS },
      ]);
    } catch (error) {
      if (error instanceof StrictCounterUnavailableError) throw chatUnavailable();
      throw error;
    }
    const keys = [minuteKey, dayKey];
    if (minute > this.perMinute || day > this.perDay) {
      await this.counter.decrementAll(keys);
      throw chatQuotaExceeded(minute > this.perMinute ? 'minute' : 'day');
    }
    let refunded = false;
    return {
      refund: async () => {
        if (refunded) return;
        refunded = true;
        await this.counter.decrementAll(keys);
      },
    };
  }
}
