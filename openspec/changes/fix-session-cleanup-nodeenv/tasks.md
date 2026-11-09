# Tasks

Executor: `backend`. Verificação geral: `cd packages/backend && yarn -s type-check && yarn -s lint:check && yarn -s test`.

- [x] 1. Specs primeiro: `data-retention.service.spec.ts` (sessões expiradas), `env.schema.spec.ts` (NODE_ENV obrigatório),
      `auth.controller.spec.ts` (cookie `secure` via ConfigService). Ver falhar: `yarn -s test`.
- [x] 2. Implementar nos três arquivos de código e em `docs/ENVIRONMENT_VARIABLES.md`.
- [x] 3. `grep -rn "process\.env" packages/backend/src --include=*.ts | grep -v "\.spec\.ts"` sem resultado.
- [x] 4. `yarn -s type-check && yarn -s lint:check && yarn -s test`.
- [ ] 5. (Aguarda decisão do dono) teto de sessões por usuário: fora desta change.
