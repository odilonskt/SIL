# Tasks

Executor: `backend` (+ exemplos/compose, que são só linhas). Issues: #65, #278, #95, #96 (sem criar novas).

## 1. #65 config
- [ ] 1.1 Spec de `env.schema` (JWT_EXPIRATION, LOG_LEVEL, PORT: padrões e inválidos) e implementar no schema
- [ ] 1.2 Teste do `AuthService`/`AuthModule` com `JWT_EXPIRATION` customizada (JWT, `Session.expiresAt`, cookie) e usar o valor
- [ ] 1.3 `main.ts`: `PORT` e `LOG_LEVEL` via `ConfigService` (2 linhas); helper `log-levels` com spec
- [ ] 1.4 Remover `APP_PORT` do `environment` do backend em `docker-compose.prod.yml` (staging fica de fora: change de homologação em andamento); ajustar `.env*.example` e `docs/ENVIRONMENT_VARIABLES.md`

## 2. #278 env
- [ ] 2.1 `AI_MAX_GENERATIONS_PER_MINUTE` em `.env.production.example` e `packages/backend/.env.docker.example`; conferir com o grep da issue

## 3. #95 forgot-password
- [ ] 3.1 Teste vermelho: transação e mail que não terminam bloqueiam `forgotPassword`; depois mover o trabalho para segundo plano com erro logado

## 4. #96 health
- [ ] 4.1 Teste vermelho: 3 sondagens criam 3 clientes; depois cliente único lazy + `onModuleDestroy`
