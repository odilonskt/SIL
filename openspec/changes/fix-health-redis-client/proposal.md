## Why

`HealthService.checkRedis` cria um cliente `ioredis` novo (`new Redis(...)`) a cada sondagem, e as rotas públicas de
status não têm limite por IP (`GET /status` usa `@SkipThrottle({ default: true, 'api-key': true })`). Issue #96.

Estado em `develop` verificado: o resultado já é cacheado por 5 s com sondagem compartilhada
(`health.service.ts`, `HEALTH_CACHE_TTL_MS` e `inflight`), então 100 chamadas seguidas já fazem 1 sondagem, coberto por
`health.service.spec.ts`. O que continua aberto: (1) uma conexão Redis nova a cada sondagem (a cada 5 s por instância,
com abertura/fechamento de socket); (2) `GET /status` sem nenhum limite por IP.

## What Changes

- `HealthService` passa a usar o `RedisService` compartilhado (`shared/redis`), um único cliente reutilizado, com novo
  método `ping(timeoutMs)` que nunca lança (devolve boolean). Sem `new Redis` no health.
- `GET /status` troca o `@SkipThrottle` dos dois throttlers por `@Throttle` explícito nos dois (`default` e `api-key`) em
  120/min por IP: folgado para o healthcheck do Docker (a cada 30 s) e monitores externos, mas limitado.
- Mantidos: cache de 5 s e falha do Redis refletida como `degraded`/503 sem lançar.

Fora de escopo: `limit_req` no nginx (devops).

## Capabilities

### New Capabilities
- `service-status`: a checagem de saúde reaproveita uma conexão Redis, é cacheada e tem limite por IP.

## Impact

- `packages/backend/src/modules/health/{health.service,health.module,health.controller}.ts` e specs,
  `packages/backend/src/modules/shared/redis/redis.service.ts` e spec.
