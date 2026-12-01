import { ContentPolicy, DEFAULT_CONTENT_POLICY } from './content-policy';

/**
 * Política anti-banimento: regras PURAS (sem Redis, sem relógio global). O que cada número significa está em
 * docs/ZAPI_WHATSAPP_GRUPOS.md. Para mudar um limite, mude `DEFAULT_SEND_POLICY` ou a variável de ambiente.
 */
export interface ZapiSendPolicy extends ContentPolicy {
  /** Janela de silêncio no horário de Brasília: início inclusive, fim exclusive (22 → 7 atravessa a meia-noite). */
  quietStartHour: number;
  quietEndHour: number;
  /** Intervalo mínimo entre dois envios da mesmo canal, mais uma variação aleatória de 0 a `gapJitterSeconds`. */
  minGapSeconds: number;
  gapJitterSeconds: number;
  /** Se o próximo horário livre estiver além disso, o envio é adiado em vez de segurar o job. */
  maxWaitSeconds: number;
  hourlyCapPerChannel: number;
  /** Número novo na nossa base: `warmupDailyLimit` envios por dia nos primeiros `warmupDays` dias. */
  warmupDays: number;
  warmupDailyLimit: number;
}

export const DEFAULT_SEND_POLICY: ZapiSendPolicy = {
  quietStartHour: 22,
  quietEndHour: 7,
  minGapSeconds: 90,
  gapJitterSeconds: 60,
  maxWaitSeconds: 30,
  hourlyCapPerChannel: 10,
  warmupDays: 3,
  warmupDailyLimit: 10,
  ...DEFAULT_CONTENT_POLICY,
};

/** Por que um envio foi segurado. */
export type ThrottleReason =
  | 'QUIET_HOURS'
  | 'PLAN_DAILY_LIMIT'
  | 'WARMUP_DAILY_LIMIT'
  | 'HOURLY_LIMIT'
  | 'TOO_SOON'
  | 'GUARD_UNAVAILABLE';

/** Só esperar resolve em minutos: intervalo mínimo e guarda fora do ar. Os demais exigem outro dia ou outra hora. */
export const RETRYABLE_THROTTLE_REASONS: ReadonlySet<ThrottleReason> = new Set([
  'TOO_SOON',
  'GUARD_UNAVAILABLE',
]);

export type Reservation =
  { allowed: true; waitMs: number } | { allowed: false; reason: ThrottleReason };

const TIME_ZONE = 'America/Sao_Paulo';
const MS_PER_DAY = 86_400_000;

/** Data (YYYY-MM-DD) e hora (0-23) no fuso do Brasil: o "dia" do cliente, não o do servidor. */
export function brazilClock(now: Date): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}

export function isQuietHour(hour: number, policy: ZapiSendPolicy): boolean {
  const { quietStartHour: start, quietEndHour: end } = policy;
  if (start === end) {
    return false;
  }
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

/** Teto diário da instância: o do plano, reduzido enquanto o número está em aquecimento. */
export function effectiveDailyCap(
  planLimit: number,
  firstSendAt: Date | null,
  now: Date,
  policy: ZapiSendPolicy,
): number {
  const ageDays = firstSendAt ? (now.getTime() - firstSendAt.getTime()) / MS_PER_DAY : 0;
  return ageDays < policy.warmupDays ? Math.min(planLimit, policy.warmupDailyLimit) : planLimit;
}

/** Variação aleatória do intervalo, injetável para teste. */
export function randomJitterMs(policy: ZapiSendPolicy, random: () => number = Math.random): number {
  return Math.floor(random() * policy.gapJitterSeconds * 1000);
}
