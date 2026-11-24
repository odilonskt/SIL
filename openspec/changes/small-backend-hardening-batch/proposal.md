## Why

Dois achados pequenos e independentes do backend, agrupados num PR (issues #65 e #278). Os itens #95 e #96, que esta change previa, já foram entregues na `develop` por outros PRs.

- **#65** `JWT_EXPIRATION`, `LOG_LEVEL` e `PORT` estão documentadas, mas o código as ignora: `auth.module.ts` e
  `auth.service.ts` fixam `'7d'`, nada lê `LOG_LEVEL`, e `main.ts` lê `PORT` com `configService.get('PORT') || 3001`
  sem declarar `PORT` em `env.schema.ts` (regra do repo). `APP_PORT` é repassada ao container sem ser lida.
- **#278** `AI_MAX_GENERATIONS_PER_MINUTE` já está no schema, em `.env.example`, `packages/backend/.env.example`, nos
  compose e na doc, mas falta em `.env.production.example` e `packages/backend/.env.docker.example`.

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

## Decisões e fora de escopo

- Não troca algoritmo/segredo do JWT; não mexe em refresh token; variáveis ausentes dos exemplos além das listadas
  (`CREDENTIAL_ENCRYPTION_KEY`, `FRONTEND_URL`, `CORS_ORIGIN`) seguem com `harden-credential-crypto-and-config`.

## Capabilities

### New Capabilities
- `backend-hardening`: configuração lida só pelo schema e usada de fato; exemplos e documentação batem com o schema.
