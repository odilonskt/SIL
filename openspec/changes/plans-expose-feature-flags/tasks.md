## 1. Backend (executor: backend)

- [ ] 1.1 Escrever spec Jest em `payments.service.spec.ts`: `listPlans` retorna `automaticModeEnabled` e `maxAiGenerationsPerMonth`. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=payments"` (falha antes do código)
- [ ] 1.2 Escrever spec em `plan-access.service.spec.ts`: método único de automação (válida + flag = true; FREE = false; expirada = false). Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=plan-access"`
- [ ] 1.3 `schema.prisma`: `automaticModeEnabled Boolean @default(false)` em `Plan`; nova migration em `prisma/migrations/` (ALTER TABLE + `UPDATE "Plan" SET "automaticModeEnabled" = true WHERE "apiEnabled" = true`); não editar migrations existentes. Verificar com `powershell -Command "yarn --cwd packages/backend prisma:generate"` e `git diff --name-status main -- packages/backend/prisma/migrations`
- [ ] 1.4 `seed.ts`: campo no `PlanSeed`, `true` nos planos com `apiEnabled: true`, `false` em FREE/STARTER. Verificar com `powershell -Command "yarn db:seed"` (rodar duas vezes, sem erro)
- [ ] 1.5 `PlanAccessService`: ponto único de automação; `PlanFeatureGuard` e `CampaignsService` passam a usá-lo. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern='plan-access|campaigns|automation'"`
- [ ] 1.6 `PLAN_SELECT` em `payments.service.ts`: incluir `automaticModeEnabled` e `maxAiGenerationsPerMonth`. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=payments"` e `powershell -Command "yarn --cwd packages/backend type-check"`

## 2. Frontend (executor: frontend)

- [x] 2.1 Atualizar `pricing-matrix.test.tsx`: linha `marketplaces` presente; linha de automação com e sem o campo. Verificar com `powershell -Command "yarn --cwd packages/frontend test pricing-matrix"` (falha antes do código) — evidência: pricing-matrix 14/14 passam, type-check ok, "marketplaces" em 7 arquivos
- [x] 2.2 `pricing-matrix.tsx`: linha `marketplaces` (texto, sem número) em `buildRows`/`renderCell`, só tokens de cor; ajustar `Plan` em `components/settings/types.ts` se preciso. Verificar com `powershell -Command "yarn --cwd packages/frontend test pricing-matrix"` — evidência: pricing-matrix 14/14 passam, type-check ok, "marketplaces" em 7 arquivos
- [x] 2.3 Chave `Pricing.marketplaces` (e texto da célula) em `messages/{ar,en,es,ja,ko,pt,zh}.json`, pt primeiro, copy própria. Verificar com `powershell -Command "yarn --cwd packages/frontend type-check"` e `rg -c '"marketplaces"' packages/frontend/messages` (7 arquivos) — evidência: pricing-matrix 14/14 passam, type-check ok, "marketplaces" em 7 arquivos

## 3. Validação final

- [x] 3.1 Rodar tudo. Verificar com `powershell -Command "yarn type-check; yarn test"` e `openspec validate plans-expose-feature-flags --strict` Evidência: type-check PASS; backend 67 suítes/1174 testes PASS; frontend 78 suítes/687 testes PASS isolado (na 1ª rodada paralela, 3 timeouts de 5s em plans-section e features-demo, fora do diff, passaram ao reexecutar); openspec validate --strict válido.
