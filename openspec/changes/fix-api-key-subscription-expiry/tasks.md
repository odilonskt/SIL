Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz); a partir do WSL use `cmd.exe /c "cd /d <caminho> && yarn
..."`. Em toda correção a ordem é: teste que reproduz a falha e **falha**, depois a correção, depois `security-review`
se o diff tocar auth/chaves (toca).

## 1. `PlanAccessService.hasApiAccess` (backend)

- [ ] 1.1 Escrever em `plan-access.service.spec.ts` os cinco cenários de `api-key-plan-access` para `hasApiAccess`
      (vigente+apiEnabled, vencida, status != ACTIVE, apiEnabled false, sem assinatura), seguindo o padrão dos testes
      de `hasAutomationAccess` já existentes no arquivo. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=plan-access.service` e confirmar que falham (o método ainda
      não existe)
- [ ] 1.2 Implementar `hasApiAccess(userId): Promise<{ hasAccess: boolean; maxApiRequestsPerMonth: number | null }>`
      em `plan-access.service.ts`, reaproveitando `isSubscriptionValid` (já usada por `hasAutomationAccess`) e
      selecionando `plan.apiEnabled` e `plan.maxApiRequestsPerMonth`. Ver `design.md` para a assinatura e por que o
      limite mensal entra no retorno. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=plan-access.service && yarn --cwd packages/backend type-check`

## 2. `ApiKeyGuard` usa `PlanAccessService` (backend)

- [ ] 2.1 Em `api-keys.module.ts`, importar `PlanAccessModule` (`../shared/plan-access/plan-access.module`) e injetar
      `PlanAccessService` no construtor de `ApiKeyGuard`. Trocar o `select` da consulta de `ApiKey` (hoje com
      `user.subscription.{status, plan.{apiEnabled, maxApiRequestsPerMonth}}`) para trazer só `id`, `userId`,
      `revokedAt`, `expiresAt`. Trocar a checagem de plano (hoje `!subscription || subscription.status !== 'ACTIVE' ||
      !subscription.plan.apiEnabled`) por `const { hasAccess, maxApiRequestsPerMonth } = await
      this.planAccess.hasApiAccess(apiKey.userId)`, mantendo a mesma mensagem (`'O plano atual da conta não inclui
      acesso à API'`), o mesmo `ForbiddenException` e o mesmo `usageLog.record` na recusa. A cota mensal continua
      usando `maxApiRequestsPerMonth` devolvido pelo método. Verificar com
      `yarn --cwd packages/backend type-check`
- [ ] 2.2 Em `api-key.guard.subscription-expiry.qa.spec.ts`, trocar `it.failing` por `it`, atualizar a construção do
      guard para `new ApiKeyGuard(prisma, usageLog, planAccess)` com um `planAccess` falso (`hasApiAccess` mockado
      devolvendo `{ hasAccess: false, maxApiRequestsPerMonth: null }` para o caso de assinatura vencida), e remover do
      mock de `prisma.apiKey.findUnique` os campos de `user.subscription` que o guard não lê mais (manter só o
      necessário pro teste, já que o guard delega a decisão ao `planAccess` falso). Verificar com
      `yarn --cwd packages/backend test --testPathPattern=api-key.guard.subscription-expiry` passando de verdade (sem
      `.failing`)
- [ ] 2.3 Em `public-api.http.spec.ts`, adicionar `PlanAccessService` ao `TestingModule` (real, com `PrismaService`
      mockado já presente no módulo, ou um `useValue` mockado equivalente ao comportamento atual descrito pelos dados
      de `KEYS`: `ACTIVE_PLAN` → `hasAccess: true`; `noApiPlan` → `hasAccess: false`; `inactiveSub` → `hasAccess:
      false`; `quotaExhausted` → `hasAccess: true` com `maxApiRequestsPerMonth: 5`), preservando todos os cenários já
      cobertos (401/403/200 por rota, log de uso, limite por minuto). Se usar o `PlanAccessService` real, alimentar o
      Prisma falso com uma tabela `subscription.findUnique` equivalente aos dados de `KEYS`. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=public-api.http`
- [ ] 2.4 Rodar a suíte inteira do módulo e tipos. Verificar com
      `yarn --cwd packages/backend test --testPathPattern="api-key|public-api|plan-access" && yarn --cwd packages/backend type-check`

## 3. Revisão e fechamento (backend)

- [ ] 3.1 Rodar `security-review` sobre o diff (foco: `ApiKeyGuard` não voltou a fazer consulta ad hoc de
      `Subscription`/`Plan`; a mensagem de recusa não revela se a causa foi plano sem API ou assinatura vencida;
      nenhuma rota de `public-api` ficou sem a checagem). Verificar com o relatório sem achado de severidade média ou
      alta em aberto
- [ ] 3.2 Rodar `yarn --cwd packages/backend lint:check` (nunca `yarn lint`, que reescreve arquivos) e a suíte
      completa do backend. Verificar com `yarn --cwd packages/backend lint:check && yarn --cwd packages/backend test`

## Workflow follow-up

`qa` confirma manualmente o cenário de reprodução da issue #91 (chave válida + `expiresAt` de ontem → 403) contra um
Postgres real, e que uma chave com assinatura vigente continua 200; `reviewer` confere a spec e o `CLAUDE.md` no diff
antes do PR; arquivar a change (`openspec archive`) só depois de mergeada em `develop`.
