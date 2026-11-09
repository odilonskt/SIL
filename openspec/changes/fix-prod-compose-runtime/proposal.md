## Why

O `docker-compose.prod.yml` não sobe um stack de produção funcional:

- **Sem Redis.** O compose (versão em HEAD) só tem `postgres`, `backend`, `frontend` e `nginx`. O backend depende de
  Redis no rate limit (`ThrottlerStorageRedisService` em `app.module.ts`, compartilhado entre instâncias) e nas filas
  BullMQ (`campaigns`, `automation`). `REDIS_URL` é opcional em `env.schema.ts` e cai para `redis://localhost:6379`,
  que dentro do container não existe: o rate limit passa a falhar e o `GET /api/v1/status` responde 503
  (`services.redis: "down"`).
- **Healthcheck que não pode passar.** O healthcheck do backend usa `curl`, mas o estágio `production` de
  `packages/backend/Dockerfile` (`node:22-alpine`) não instala curl; só o estágio `development` faz `apk add curl`. O
  mesmo vale para o frontend (`packages/frontend/Dockerfile`, estágio `production`, sem curl). Resultado: o container
  nunca fica `healthy` e o `depends_on: condition: service_healthy` do frontend nunca é satisfeito.

Quem sente: quem faz deploy com `make docker-up` / `scripts/prod.sh docker:up`, e qualquer ambiente que suba o compose
de produção.

Observação de estado: em HEAD o healthcheck do backend aponta para `/api/health` (rota que não existe, o prefixo global
é `api/v1` e o controller é `status`); a árvore de trabalho já corrige para `/api/v1/status` (change
`fix-dev-environment`, task 1.3, ainda aberta). Esta change não refaz essa correção de caminho: exige que o healthcheck
efetivamente passe, o que depende dela e da remoção do curl.

## What Changes

- Adicionar o serviço `redis` (`redis:7-alpine`) ao `docker-compose.prod.yml`, com volume nomeado, persistência AOF,
  healthcheck `redis-cli ping`, `restart: unless-stopped`, rede `feedback-network` e **sem porta publicada no host**.
- `backend`: `REDIS_URL` no `environment`, apontando para `redis:6379` (com senha: `redis://:${REDIS_PASSWORD}@redis:6379`,
  conforme `harden-compose-network-exposure`), e `depends_on` de `redis` com `service_healthy`.
- Healthchecks do backend e do frontend em produção passam a usar só o que existe na imagem alpine (`wget` do busybox,
  em `127.0.0.1`), sem instalar pacote novo e sem alterar o estágio `development`.
- Fora de escopo (apenas registrado): senha no Redis, remoção da porta publicada do Postgres em produção, tornar
  `REDIS_URL` obrigatório em produção no `env.schema.ts` (backend), e a revisão dos `COPY` do estágio `production` do
  frontend (os caminhos `packages/frontend/...` sob `WORKDIR /app/packages/frontend` parecem aninhados; não verificado
  aqui, vira issue do `devops` se o frontend não subir).

## Capabilities

### New Capabilities
- `prod-compose-runtime`: o compose de produção sobe todas as dependências do backend, cada uma com healthcheck, e o
  backend fica `healthy`.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de Compose -->

## Impact

- `docker-compose.prod.yml` (serviço `redis`, `backend.environment`, `backend.depends_on`, dois healthchecks, volume
  `redis_data`).
- `docs/DEPLOY.md` e `docs/PRODUCTION_SETUP.md`: citar o Redis na lista de serviços de produção.
- Sem migração de banco, sem variável de ambiente nova exigida (usa o hostname do serviço), sem mudança em
  `packages/*/Dockerfile`.
- Coordena com `fix-dev-environment` (task 1.3 toca a mesma linha do healthcheck): aplicar uma só vez, sem conflito.
