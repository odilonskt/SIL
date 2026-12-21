// Os specs chamam isto antes de importar o AppModule (que é quem lê o .env): sem isto o REDIS_URL do .env não vale aqui.
import 'dotenv/config';
import Redis from 'ioredis';

/**
 * Zera só os contadores do throttler (chaves `{hash:default}:*` e `{hash:api-key}:*`). Os e2e rodam um spec atrás do
 * outro, do mesmo IP, e o limite de escrita é por minuto no Redis: sem isso, um spec esgota a cota do seguinte.
 * Nunca usa FLUSHALL/FLUSHDB: o Redis do .env pode ter filas BullMQ e sessões de outros testes.
 */
export async function resetThrottle(): Promise<void> {
  const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
  });
  try {
    for (const suffix of ['default', 'api-key']) {
      const stream = redis.scanStream({ match: `{*:${suffix}}:*`, count: 200 });
      for await (const keys of stream as AsyncIterable<string[]>) {
        if (keys.length) await redis.del(...keys);
      }
    }
  } finally {
    redis.disconnect();
  }
}
