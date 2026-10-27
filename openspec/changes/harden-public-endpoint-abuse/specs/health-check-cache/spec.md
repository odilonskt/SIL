# Spec Delta

## Purpose

O health check público continua refletindo o estado real das dependências, mas não deixa um loop de requisições
anônimas gerar uma query no banco e uma conexão Redis por chamada.

## ADDED Requirements

### Requirement: O relatório de saúde tem cache curto e sondagem compartilhada
`HealthService.check()` SHALL reaproveitar o último relatório por 5 segundos, SHALL compartilhar uma sondagem em andamento entre chamadas concorrentes e SHALL fazer no máximo uma consulta ao banco e uma conexão Redis por janela de 5 s por instância. O relatório (e portanto o 200 ou 503 do controller) SHALL refletir o estado real na primeira chamada depois de a janela expirar.

#### Scenario: Chamadas dentro da janela
- **WHEN** `check()` é chamado 100 vezes em 1 s
- **THEN** `$queryRaw` é chamado 1 vez, o cliente Redis é criado 1 vez e as 100 respostas têm o mesmo `timestamp`

#### Scenario: Chamadas concorrentes
- **WHEN** 20 chamadas a `check()` começam ao mesmo tempo com o cache vazio
- **THEN** a sondagem roda uma única vez e as 20 recebem o mesmo relatório

#### Scenario: Janela expirada
- **WHEN** passam mais de 5 s desde a última sondagem e `check()` é chamado
- **THEN** uma nova sondagem roda e o relatório novo substitui o anterior

#### Scenario: Dependência cai
- **WHEN** o Redis fica indisponível e passam mais de 5 s
- **THEN** o próximo `check()` devolve `redis: "down"` e `status: "degraded"`, e `GET /status` responde 503

### Requirement: Contrato e isenções do `/status` não mudam
`GET /status` SHALL continuar público, isento dos dois throttlers (`default` e `api-key`) e responder 200 com `status: "ok"` ou 503 com `status: "degraded"`, mesmo formato de corpo.

#### Scenario: Metadados e formato
- **WHEN** se inspeciona `GET /status` e se chama `check()` com banco e Redis no ar
- **THEN** a rota está com `@Public()` e `@SkipThrottle({ default: true, 'api-key': true })` e o corpo traz `status`, `timestamp` e `services.api|database|redis`
