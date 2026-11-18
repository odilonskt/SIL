import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../../shared/redis/redis.service';
import {
  Reservation,
  ThrottleReason,
  ZapiSendPolicy,
  brazilClock,
  effectiveDailyCap,
  randomJitterMs,
} from '../domain/send-policy';
import { ReserveSendInput, SendThrottle } from '../domain/zapi.ports';

const DAY_TTL_SECONDS = 2 * 24 * 3600;
const HOUR_TTL_SECONDS = 2 * 3600;
const FIRST_SEND_TTL_SECONDS = 30 * 24 * 3600;

/**
 * Tudo numa chamada atômica: confere os quatro tetos antes de gastar qualquer um, para uma recusa nunca consumir cota.
 * KEYS: usuário/dia, instância/dia, instância/hora, instância/próximo envio permitido.
 * ARGV: teto do plano, teto da instância (aquecimento), teto por hora, agora (ms), intervalo (ms), jitter (ms),
 * espera máxima (ms), TTL dia, TTL hora.
 * Retorno: [0, esperaMs] reservado | [1] plano | [2] aquecimento | [3] hora | [4] cedo demais.
 */
const RESERVE_SCRIPT = `
local userDay = tonumber(redis.call('GET', KEYS[1]) or '0')
local instDay = tonumber(redis.call('GET', KEYS[2]) or '0')
local instHour = tonumber(redis.call('GET', KEYS[3]) or '0')
local nextAllowed = tonumber(redis.call('GET', KEYS[4]) or '0')
local now = tonumber(ARGV[4])
if userDay >= tonumber(ARGV[1]) then return {1, 0} end
if instDay >= tonumber(ARGV[2]) then return {2, 0} end
if instHour >= tonumber(ARGV[3]) then return {3, 0} end
local start = math.max(now, nextAllowed)
local wait = start - now
if wait > tonumber(ARGV[7]) then return {4, wait} end
redis.call('INCR', KEYS[1]); redis.call('EXPIRE', KEYS[1], tonumber(ARGV[8]))
redis.call('INCR', KEYS[2]); redis.call('EXPIRE', KEYS[2], tonumber(ARGV[8]))
redis.call('INCR', KEYS[3]); redis.call('EXPIRE', KEYS[3], tonumber(ARGV[9]))
redis.call('SET', KEYS[4], start + tonumber(ARGV[5]) + tonumber(ARGV[6]), 'EX', tonumber(ARGV[8]))
return {0, wait}
`;

const REASON_BY_CODE: Readonly<Record<number, ThrottleReason>> = {
  1: 'PLAN_DAILY_LIMIT',
  2: 'WARMUP_DAILY_LIMIT',
  3: 'HOURLY_LIMIT',
  4: 'TOO_SOON',
};

/** Implementação da porta `SendThrottle` em Redis. As regras (aquecimento, horário) vêm do domínio. */
@Injectable()
export class RedisSendThrottle extends SendThrottle {
  private readonly logger = new Logger(RedisSendThrottle.name);

  constructor(private readonly redis: RedisService) {
    super();
  }

  async reserve(input: ReserveSendInput, policy: ZapiSendPolicy, now: Date): Promise<Reservation> {
    const { day, hour } = brazilClock(now);
    const { userId, instanceId } = input;
    try {
      const instanceCap = effectiveDailyCap(
        input.planDailyLimit,
        await this.firstSendAt(instanceId, now),
        now,
        policy,
      );
      const [code, waitMs] = (await this.redis.client.eval(
        RESERVE_SCRIPT,
        4,
        `zapi:u:${userId}:day:${day}`,
        `zapi:i:${instanceId}:day:${day}`,
        `zapi:i:${instanceId}:hour:${day}T${hour}`,
        `zapi:i:${instanceId}:next`,
        input.planDailyLimit,
        instanceCap,
        policy.hourlyCapPerInstance,
        now.getTime(),
        policy.minGapSeconds * 1000,
        randomJitterMs(policy),
        policy.maxWaitSeconds * 1000,
        DAY_TTL_SECONDS,
        HOUR_TTL_SECONDS,
      )) as [number, number];
      return code === 0
        ? { allowed: true, waitMs }
        : { allowed: false, reason: REASON_BY_CODE[code] ?? 'GUARD_UNAVAILABLE' };
    } catch (error) {
      this.logger.warn(
        `Guarda da Z-API indisponível: ${error instanceof Error ? error.name : 'erro'}`,
      );
      return { allowed: false, reason: 'GUARD_UNAVAILABLE' };
    }
  }

  /** Primeiro envio da instância na nossa base (grava agora se for o primeiro). */
  private async firstSendAt(instanceId: string, now: Date): Promise<Date | null> {
    const key = `zapi:i:${instanceId}:first`;
    await this.redis.client.set(key, String(now.getTime()), 'EX', FIRST_SEND_TTL_SECONDS, 'NX');
    const stored = Number(await this.redis.client.get(key));
    return Number.isFinite(stored) && stored > 0 ? new Date(stored) : null;
  }
}
