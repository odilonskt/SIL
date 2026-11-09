# Tasks

Executor: `backend`. Verificação geral: `cd packages/backend && yarn -s type-check && yarn -s lint:check && yarn -s test`.

- [x] 1. Escrever `auth.service.forgot-password.spec.ts` com os cenários do spec (mail e transação lentos nunca
      resolvidos; falha do token; conta inexistente/inativa). Rodar `yarn -s test --testPathPattern=forgot-password`
      e ver falhar.
- [x] 2. Em `auth.service.ts`, mover token + e-mail + auditoria para um método privado disparado sem `await`, com `catch`
      que loga. Rodar o mesmo comando e ver passar.
- [x] 3. `yarn -s type-check && yarn -s lint:check && yarn -s test`.
