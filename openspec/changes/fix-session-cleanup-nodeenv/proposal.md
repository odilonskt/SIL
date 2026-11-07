## Why

A tabela `Session` só cresce: `AuthService.issueSession` cria uma linha por login (7 dias de validade) e nada apaga as
expiradas. Além disso `NODE_ENV` cai em `'development'` quando falta (`config/env.schema.ts`), o que liga o Swagger,
desliga a CSP e tira o `secure` do cookie, e `auth.controller.ts` lê `process.env.NODE_ENV` direto, contra a regra do
`CLAUDE.md`. Issue #83.

## What Changes

- `DataRetentionService.run()` (job BullMQ diário já existente, `data-retention`) passa a apagar `Session` com
  `expiresAt` no passado e devolve `expiredSessions` no resultado. Idempotente.
- `NODE_ENV` passa a ser obrigatório no Zod (sem `default`): o boot falha citando a variável quando falta.
  `.env.example` e `docker-compose*.yml` já definem a variável; os testes Jest definem `NODE_ENV=test` sozinhos.
- `auth.controller.ts` usa `ConfigService` (`configService.get('NODE_ENV')`) no lugar de `process.env`.

**Pendente de decisão do dono (não implementado aqui)**: teto de sessões por usuário. Pergunta registrada na issue.

## Capabilities

### New Capabilities
- `session-retention`: sessões expiradas são removidas periodicamente.
- `runtime-environment`: `NODE_ENV` ausente impede o boot; nenhum `process.env` fora de `config/` no código de produção.

## Impact

- `packages/backend/src/modules/data-retention/data-retention.service.ts` e spec; `config/env.schema.ts` e spec;
  `modules/auth/auth.controller.ts` e spec; `docs/ENVIRONMENT_VARIABLES.md`.
- Observação de coordenação: outra change (`harden-credential-crypto-and-config`) também edita `env.schema.ts`.
