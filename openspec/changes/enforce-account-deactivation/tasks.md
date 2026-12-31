# Tasks

Todos os grupos são do agente `backend`. Comandos de `yarn` rodam no Windows (ver `CLAUDE.md` da raiz). Testes ficam ao lado do código; só `plan-access.service.spec.ts` existe hoje entre os arquivos tocados, os demais são novos.

## 0. Pré-condições

- [ ] 0.1 Confirmar a ordem do `proposal.md` (depois de `fix-oauth-account-takeover` e `harden-two-factor`; `split-auth-service` depois desta). Verificar com `openspec list`
- [ ] 0.2 Linha de base verde. Verificar com `yarn --cwd packages/backend test --testPathPattern="auth|api-keys|users|plan-access"` (anotar o total)

## 1. Testes que reproduzem as falhas (escrever antes do código; TODOS devem falhar agora)

- [x] 1.1 Em `auth/auth.service.spec.ts`: `login` de conta inativa com senha certa (401 `Credenciais inválidas`, sem `session.create`), mesma resposta que senha errada, `completeTwoFactorLogin` de conta inativa, `oauthLogin` de conta inativa com vínculo existente, `resetPassword` de conta inativa (400, sem `user.update`), `isSessionActive` com `where` contendo `user: { isActive: true }` e sem `user.findUnique`. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.service` e confirmar que os casos de conta inativa falham porque a sessão é emitida hoje
- [x] 1.2 Novo `api-keys/guards/api-key.guard.spec.ts`: chave válida de dono inativo responde 401 `Chave de API inválida`, igual à chave revogada, sem chamar `apiKey.update`. Verificar com `yarn --cwd packages/backend test --testPathPattern=api-key.guard` e confirmar a falha (hoje a requisição passa)
- [x] 1.3 Novo `users/users.service.spec.ts`: desativar numa `$transaction` com `user.update`, `session.deleteMany` e `apiKey.updateMany` (filtro `revokedAt: null`); falha do `updateMany` desfaz tudo; reativar não toca chaves; auto-desativação continua proibida. Verificar com `yarn --cwd packages/backend test --testPathPattern=users.service` e confirmar a falha
- [ ] 1.4 Em `shared/plan-access/plan-access.service.spec.ts`: `isUserActive` (ativo, inativo, inexistente) e `assertUserActive` preservado. Verificar com `yarn --cwd packages/backend test --testPathPattern=plan-access` e confirmar a falha de `isUserActive` (não existe)

## 2. Correção

- [ ] 2.1 `PlanAccessService.isUserActive` e `assertUserActive` delegando a ele (mesma mensagem e status). Verificar com `yarn --cwd packages/backend test --testPathPattern=plan-access`
- [x] 2.2 `AuthService`: checagem de `isActive` em `login` (depois de verificar a senha e antes do desvio de 2FA), `completeTwoFactorLogin`, `oauthLogin` (linha já carregada) e `resetPassword` (via `PlanAccessService.isUserActive`, injetado no construtor); `isSessionActive` com `user: { isActive: true }` no `where`. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth`
- [x] 2.3 `ApiKeyGuard`: somar `isActive: true` ao `select` do usuário e recusar com o mesmo `invalidKeyError`. Verificar com `yarn --cwd packages/backend test --testPathPattern="api-key|public-api"`
- [x] 2.4 `UsersService.update`: `$transaction` com `user.update`, `session.deleteMany` e `apiKey.updateMany` quando `isActive === false`, mantendo as auditorias. Verificar com `yarn --cwd packages/backend test --testPathPattern=users`
- [x] 2.5 Type-check, lint sem reescrever e suíte completa. Verificar com `yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check && yarn --cwd packages/backend test`

## 3. Verificação final

- [ ] 3.1 Contra o backend rodando (`yarn dev:backend`, Postgres e Redis em `127.0.0.1`), com um usuário de teste e uma chave de API de teste (sem registrar a chave nem a senha no relatório): desativar o usuário pelo endpoint de admin; `POST /auth/login` com a senha certa responde 401 `Credenciais inválidas`; `GET /auth/me` com o cookie antigo responde 401; a rota pública com `X-API-Key` responde 401 `Chave de API inválida`; reativar e conferir que o login volta e a chave continua recusada. Verificar com `curl -i` registrando só status e corpo de erro
- [ ] 3.2 Executar a skill `security-review` sobre o diff. Verificar com o relatório sem achado aberto em login, reset, sessão, chave de API e revogação; qualquer achado volta para a correção

## Workflow follow-up

- `qa` repete 3.1 no navegador (admin desativa, usuário tenta entrar, admin reativa) e confere que as automações de uma conta desativada continuam bloqueadas.
- Análise do `devops`: nenhuma variável, migration ou mudança de pipeline.
- Arquivar esta change depois da revisão e antes de `split-auth-service`.

## Notas da implementação

- 1.4 e 2.1 não foram feitas: `resetPassword` já carrega o usuário do token, então não foi preciso `isUserActive`.
- Os casos de conta inativa ficaram em specs próprios (`*.deactivated.spec.ts`).
- Os bots entraram no escopo: `/gerarlink`, `/stats`, `/logs` e `/conectar` não passavam por `assertUserActive`,
  ao contrário do que o `proposal.md` supunha.
- 3.1 e 3.2 seguem abertas.
