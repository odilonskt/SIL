import { ConfigService } from '@nestjs/config';

export interface PgPoolSettings {
  max: number;
  min: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
}

// Mesmos defaults do env.schema.ts: valem se o ConfigService não trouxer o valor (ex.: testes).
const DEFAULTS = { max: 10, min: 2, idle: 30_000, connect: 5_000 };

/**
 * Pool do Postgres por instância. Sem `connectionTimeoutMillis` o pg espera para sempre quando o
 * pool esgota; com ele a requisição falha rápido em vez de acumular. `min` nunca passa de `max`.
 */
export function buildPoolSettings(config: Pick<ConfigService, 'get'>): PgPoolSettings {
  const max = config.get<number>('DATABASE_POOL_MAX') ?? DEFAULTS.max;
  const min = Math.min(config.get<number>('DATABASE_POOL_MIN') ?? DEFAULTS.min, max);
  return {
    max,
    min,
    idleTimeoutMillis: config.get<number>('DATABASE_POOL_IDLE_TIMEOUT_MS') ?? DEFAULTS.idle,
    connectionTimeoutMillis:
      config.get<number>('DATABASE_POOL_CONNECTION_TIMEOUT_MS') ?? DEFAULTS.connect,
  };
}
