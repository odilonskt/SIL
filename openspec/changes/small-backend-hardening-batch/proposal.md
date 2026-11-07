## Why

Quatro achados pequenos e independentes do backend, agrupados num PR (issues #65, #278, #95, #96):

- **#65** `JWT_EXPIRATION`, `LOG_LEVEL` e `PORT` estão documentadas, mas o código as ignora: `auth.module.ts` e
  `auth.service.ts` fixam `'7d'`, nada lê `LOG_LEVEL`, e `main.ts` lê `PORT` com `configService.get('PORT') || 3001`
  sem declarar `PORT` em `env.schema.ts` (regra do repo). `APP_PORT` é repassada ao container sem ser lida.
- **#278** `AI_MAX_GENERATIONS_PER_MINUTE` já está no schema, em `.env.example`, `packages/backend/.env.example`, nos
  compose e na doc, mas falta em `.env.production.example` e `packages/backend/.env.docker.example`.
- **#95** `POST /auth/forgot-password` responde a mesma mensagem, mas o caminho "e-mail existe" aguarda a transação do
  token, o enfileiramento do e-mail e o audit log antes de responder; o "não existe" retorna logo após o `findUnique`.
  A diferença de latência permite enumerar contas.
- **#96** `HealthService.checkRedis()` cria (`new Redis`) e descarta uma conexão a cada sondagem. O cache de 5 s e a
  sondagem compartilhada (já em `develop`) limitam a uma por 5 s por instância, mas ainda é abrir/fechar conexão
  sem necessidade, em rota pública.

## What Changes

- `env.schema.ts`: `JWT_EXPIRATION` (padrão `7d`, formato aceito por `jsonwebtoken`: segundos ou número + `s|m|h|d|w`),
  `LOG_LEVEL` (`error|warn|info|debug|verbose`, padrão `info`) e `PORT` (1..65535, padrão `3001`).
- `JwtModule` e `AuthService.issueSession` usam `JWT_EXPIRATION`; a expiração da `Session` e o `maxAge` do cookie
  `access_token` derivam do mesmo valor (hoje 7 dias fixos), para não divergirem do JWT.
- `main.ts` (só 2 linhas): `PORT` lido do schema e `app.useLogger(...)` com os níveis de `LOG_LEVEL`.
- `docker-compose.prod.yml`: remove o repasse `APP_PORT` ao container (o mapeamento da
  porta do host por `APP_PORT` fica). O `docker-compose.staging.yml` tem o mesmo repasse inútil, mas fica de fora para não
  conflitar com a change do ambiente de homologação em andamento.
- Exemplos `.env*.example` e `docs/ENVIRONMENT_VARIABLES.md` batem com o schema (inclui `AI_MAX_GENERATIONS_PER_MINUTE`
  nos dois exemplos que faltavam).
- `forgotPassword`: o trabalho do caminho "existe" (transação do token, enfileiramento do e-mail na fila
  `email-outbound` com retry, audit log) roda em segundo plano com erro só logado; os dois caminhos respondem após o
  mesmo `findUnique`. O e-mail já é enfileirado no BullMQ (`MailService`), então o SMTP não está no caminho da resposta.
- `HealthService`: um cliente Redis único (lazy, `enableOfflineQueue: false`, `lazyConnect`) reutilizado entre
  sondagens e fechado em `onModuleDestroy`; o cache de 5 s e a sondagem compartilhada continuam.

## Decisões e fora de escopo

- `GET /status` continua com `@SkipThrottle({ default: true, 'api-key': true })`: o throttler usa Redis como storage,
  então com o Redis fora do ar a rota passaria a responder 500 em vez do 503 `services.redis: "down"` exigido por
  `fix-prod-compose-runtime` e consumido pela página de status. O limite por IP em produção vem do nginx
  (`limit_req zone=api_limit` em `location /api/`), e a sondagem em si não amplifica (1 por 5 s por instância).
  Se alguém quiser throttle de app nessa rota, tem de aceitar a troca 503 -> 500 com Redis fora.
- Não troca algoritmo/segredo do JWT; não mexe em refresh token; variáveis ausentes dos exemplos além das listadas
  (`CREDENTIAL_ENCRYPTION_KEY`, `FRONTEND_URL`, `CORS_ORIGIN`) seguem com `harden-credential-crypto-and-config`.
- Fila dedicada para o token de reset (#95 pede "fila com retry" para o token): não feito; a gravação do token roda
  sem `await` com erro logado e o usuário pode pedir de novo. O e-mail, uma vez gerado, vai para fila com retry.

## Capabilities

### New Capabilities
- `backend-hardening`: configuração lida só pelo schema e usada de fato; `forgot-password` sem diferença de
  latência observável; health check sem conexão Redis por chamada.
