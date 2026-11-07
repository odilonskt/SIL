## ADDED Requirements

### Requirement: A checagem de saúde reutiliza um único cliente Redis
`HealthService` SHALL checar o Redis por meio do cliente compartilhado de `RedisService` e SHALL NOT instanciar
`ioredis` por sondagem.

#### Scenario: Várias sondagens
- **WHEN** a sondagem roda 3 vezes (cache expirado entre elas)
- **THEN** `RedisService.ping` é chamado 3 vezes e nenhum cliente novo é criado

#### Scenario: 100 chamadas seguidas
- **WHEN** `check()` é chamado 100 vezes em 1 s
- **THEN** há no máximo 1 ping e 1 consulta ao banco

### Requirement: Falha do Redis aparece no status sem lançar
#### Scenario: Redis indisponível
- **WHEN** `RedisService.ping` devolve falso (erro ou timeout)
- **THEN** o relatório tem `status: 'degraded'` e `services.redis: 'down'`, e `check()` não rejeita

### Requirement: GET /status tem limite por IP
`GET /status` SHALL ser público e SHALL ter limite por IP nos dois throttlers (`default` e `api-key`), em vez de pular ambos.

#### Scenario: Metadados de throttle
- **WHEN** se inspeciona `HealthController.prototype.check`
- **THEN** há `@Throttle` para `default` e `api-key` e não há `SkipThrottle`

#### Scenario: Excesso de chamadas
- **WHEN** um IP faz mais de 120 chamadas em 1 minuto
- **THEN** recebe 429
