## ADDED Requirements

### Requirement: O compose de produção inclui o Redis do qual o backend depende
O `docker-compose.prod.yml` SHALL declarar um serviço `redis` na mesma rede do backend, com volume nomeado para
persistência, healthcheck, e SHALL NOT publicar a porta do Redis no host. O backend SHALL receber
`REDIS_URL=redis://:${REDIS_PASSWORD}@redis:6379` (o Redis exige senha: `harden-compose-network-exposure`) e SHALL
aguardar `redis` com `condition: service_healthy`.

#### Scenario: Redis declarado e isolado
- **WHEN** o desenvolvedor roda `docker compose -f docker-compose.prod.yml config`
- **THEN** o serviço `redis` aparece com `healthcheck` e volume, sem chave `ports`, e `backend.environment.REDIS_URL` é `redis://:<senha>@redis:6379`, com a senha vinda de `REDIS_PASSWORD` (obrigatória)

#### Scenario: Backend espera o Redis
- **WHEN** o stack sobe com `docker compose -f docker-compose.prod.yml up -d`
- **THEN** o backend só inicia depois de `postgres` e `redis` estarem `healthy`

#### Scenario: Redis fora do ar é detectado
- **WHEN** o container `redis` é parado com o stack no ar
- **THEN** `GET /api/v1/status` do backend responde 503 com `services.redis: "down"`, e o healthcheck do backend o marca `unhealthy`

### Requirement: Healthchecks de produção usam apenas binários presentes na imagem
Os healthchecks do backend e do frontend em `docker-compose.prod.yml` SHALL usar apenas utilitários presentes nas imagens
`production` (`node:22-alpine`), SHALL NOT depender de `curl`, e SHALL consultar `127.0.0.1` em vez de `localhost`. O
healthcheck do backend SHALL consultar `/api/v1/status`.

#### Scenario: Nenhum curl nos healthchecks de produção
- **WHEN** o desenvolvedor lê `docker compose -f docker-compose.prod.yml config`
- **THEN** nenhum `healthcheck.test` contém `curl`

#### Scenario: Binário do healthcheck existe na imagem
- **WHEN** o desenvolvedor roda `docker compose -f docker-compose.prod.yml run --rm --no-deps --entrypoint sh backend -c "command -v wget"`
- **THEN** o comando imprime um caminho e sai com código 0

### Requirement: O backend fica healthy no compose de produção
Com `JWT_SECRET` definido, o stack de produção SHALL levar `postgres`, `redis` e `backend` ao estado `healthy`, e o
backend SHALL responder 200 em `/api/v1/status` com `status: "ok"`.

#### Scenario: Stack sobe saudável
- **WHEN** o desenvolvedor roda `docker compose -f docker-compose.prod.yml up -d --build postgres redis backend` e aguarda o `start_period`
- **THEN** `docker compose -f docker-compose.prod.yml ps` mostra `postgres`, `redis` e `backend` como `healthy`

#### Scenario: Status reporta todas as dependências
- **WHEN** o stack está saudável e o desenvolvedor roda `curl -s http://127.0.0.1:3001/api/v1/status`
- **THEN** a resposta tem HTTP 200, `status: "ok"` e `services.database` e `services.redis` iguais a `"up"`
