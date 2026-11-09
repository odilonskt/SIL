import { buildPoolSettings } from './pool-config';

const configWith = (values: Record<string, number>) => ({
  get: <T>(key: string) => values[key] as T | undefined,
});

describe('buildPoolSettings', () => {
  it('usa os defaults quando nada está configurado', () => {
    expect(buildPoolSettings(configWith({}))).toEqual({
      max: 10,
      min: 2,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  });

  it('respeita os valores configurados', () => {
    expect(
      buildPoolSettings(
        configWith({
          DATABASE_POOL_MAX: 20,
          DATABASE_POOL_MIN: 4,
          DATABASE_POOL_IDLE_TIMEOUT_MS: 10_000,
          DATABASE_POOL_CONNECTION_TIMEOUT_MS: 2_000,
        }),
      ),
    ).toEqual({ max: 20, min: 4, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 2_000 });
  });

  it('nunca deixa min acima de max', () => {
    const settings = buildPoolSettings(configWith({ DATABASE_POOL_MAX: 3, DATABASE_POOL_MIN: 8 }));
    expect(settings.min).toBe(3);
    expect(settings.max).toBe(3);
  });
});
