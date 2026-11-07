# Tasks

Executor: `backend`. Verificação geral: `cd packages/backend && yarn -s type-check && yarn -s lint:check && yarn -s test`.

- [x] 1. Specs: `redis.service.spec.ts` (ping true/false/timeout), `health.service.spec.ts` (sem `ioredis`, usa `ping` do
      RedisService, 100 chamadas = 1 ping, falha vira degraded), `health.controller.spec.ts` (throttle explícito, 429 ao
      exceder). Ver falhar: `yarn -s test --testPathPattern='health|redis.service'`.
- [x] 2. `RedisService.ping`, `HealthService` com `RedisService`, `HealthModule` importa `RedisModule`, controller com
      `@Throttle`. Rodar o mesmo comando e ver passar.
- [x] 3. `yarn -s type-check && yarn -s lint:check && yarn -s test`.
