# Tasks

Executor: `backend` (+ exemplos/compose, que são só linhas). Issues: #65, #278 (sem criar novas). #95 (forgot-password em segundo plano) e #96 (cliente Redis único no health) já foram entregues na `develop` por outros PRs e saíram deste.

## 1. #65 config
- [x] 1.1 Spec de `env.schema` (JWT_EXPIRATION, LOG_LEVEL, PORT: padrões e inválidos) e implementar no schema
- [x] 1.2 Teste do `AuthService`/`AuthModule` com `JWT_EXPIRATION` customizada (JWT, `Session.expiresAt`, cookie) e usar o valor
- [x] 1.3 `main.ts`: `PORT` e `LOG_LEVEL` via `ConfigService` (2 linhas); helper `log-levels` com spec
- [x] 1.4 Remover `APP_PORT` do `environment` do backend em `docker-compose.prod.yml` (staging fica de fora: change de homologação em andamento); ajustar `.env*.example` e `docs/ENVIRONMENT_VARIABLES.md`

## 2. #278 env
- [x] 2.1 `AI_MAX_GENERATIONS_PER_MINUTE` em `.env.production.example` e `packages/backend/.env.docker.example`; conferir com o grep da issue
