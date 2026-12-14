## 1. Schema, env e docs (agente: backend)

- [ ] 1.1 `schema.prisma`: modelo `AiUsage` (`id` uuid, `model String`, `inputTokens Int`, `outputTokens Int`,
  `createdAt DateTime @default(now())`, `@@index([createdAt])`, sem relação com `User`). **Migration nova**, nunca
  editar as existentes. Verificar com `yarn --cwd packages/backend prisma:generate && yarn db:migrate`
- [ ] 1.2 `env.schema.ts`: `AI_MONTHLY_BUDGET_BRL` (`z.coerce.number().positive().default(50)`), `AI_USD_BRL_RATE`
  (`z.coerce.number().positive()`, padrão a confirmar com o dono, **Não verificado**), `APP_VERSION` (opcional).
  Documentar em `docs/ENVIRONMENT_VARIABLES.md` e `.env.example` (o custo é estimativa). Verificar com
  `grep -n "AI_MONTHLY_BUDGET_BRL" packages/backend/src/config/env.schema.ts docs/ENVIRONMENT_VARIABLES.md .env.example`

## 2. Testes vermelhos (agente: backend)

- [ ] 2.1 `ai-content.service.spec.ts`: grava `AiUsage` por chamada (tokens de saída = candidatos + thoughts); uma
  linha por tentativa; cache hit e HTTP não-ok não gravam; `create` rejeitando não derruba a geração e não loga
  prompt. Verificar com `yarn --cwd packages/backend test --maxWorkers=2 --testPathPatterns=ai-content`
- [ ] 2.2 `admin-monitoring.service.spec.ts`: custo (exemplo 1M/100k), só mês corrente (fuso `America/Sao_Paulo`,
  virada do mês), limiares 39,99 / 40 / 50, modelo sem preço, mês vazio. Verificar com
  `yarn --cwd packages/backend test --maxWorkers=2 --testPathPatterns=admin-monitoring.service`
- [ ] 2.3 `admin-monitoring.guard.spec.ts` (padrão de `admin-customers.guard.spec.ts` da outra branch): 401 sem
  token, 403 para USER/SUPPORT/ANALYST nas duas rotas, 200 para ADMIN; saúde com Redis fora devolve 200 `down`.
  Verificar com `yarn --cwd packages/backend test --maxWorkers=2 --testPathPatterns=admin-monitoring.guard`
- [ ] 2.4 Teste do env schema: orçamento 0 e `abc` falham; ausente vale 50. Verificar com
  `yarn --cwd packages/backend test --maxWorkers=2 --testPathPatterns=env.schema`

## 3. Implementação backend (agente: backend; consultar `ai` só se o prompt mudar, o que NÃO é previsto)

- [ ] 3.1 `ai-content.service.ts`: gravar `AiUsage` em `callProvider` após ler `usageMetadata` e antes das
  validações, com `try/catch` só de log. Não alterar `recordUsage`/`AiGeneration` nem a cota. Verificar com
  `yarn --cwd packages/backend test --maxWorkers=2 --testPathPatterns=ai-content`
- [ ] 3.2 Constante tipada de preços por modelo (US$/MTok, com a fonte e "Não verificado" nas linhas não
  confirmadas) e `AdminMonitoringService` (`getAiUsage`, `getHealth`) no `AdminModule` (criado por
  `feat/admin-metricas-clientes`; se ainda não estiver na base, rebasear antes). Verificar com
  `yarn --cwd packages/backend test --maxWorkers=2 --testPathPatterns=admin-monitoring`
- [ ] 3.3 `AdminMonitoringController` em `admin/monitoring` com `@Roles('ADMIN')` em cada rota, sem `@Public`.
  Verificar com `yarn --cwd packages/backend test --maxWorkers=2 --testPathPatterns=admin-monitoring.guard`
- [ ] 3.4 Fechamento do grupo. Verificar com
  `yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check` (nunca `yarn lint`, que
  reescreve arquivos)

## 4. Frontend (agente: frontend; depois `ui` e `ui-auditor`)

- [ ] 4.1 Testes: bloco IA (normal, warning, exceeded, vazio, erro, `unpricedCalls`), bloco Saúde (up, Redis down,
  uptime por instância), alerta com texto e `role`. Verificar com
  `yarn --cwd packages/frontend test --maxWorkers=2 --testPathPatterns=admin-monitoring`
- [ ] 4.2 `app/admin/monitoramento/{page,loading}.tsx` + componentes, item na `admin-sidebar.tsx`, textos nos 7
  idiomas, tokens de cor do design system (sem cor fixa). Reutilizar o padrão de `admin/clientes`. Verificar com
  `yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend lint`
- [ ] 4.3 Capturas antes/depois para o PR (claro e escuro, 375 px e desktop). Verificar com
  `ls` das capturas anexadas ao PR (sem comando automático)

## 5. Regras e documentação (agente: backend)

- [ ] 5.1 `docs/business-rules/`: acrescentar a regra de monitoramento admin (ID seguinte aos BR-ADM da
  `ADMIN_OPERATIONS.md`, se `feat/admin-metricas-clientes` já estiver mesclada; senão coordenar o ID) e atualizar o
  catálogo; anotar em BR-CONT-002 que o custo agregado passa a ser visível. Verificar com
  `grep -n "AiUsage" docs/business-rules/*.md`

## 6. Workflow follow-up (agentes: qa, security, devops)

- [ ] 6.1 `qa`: não admin não vê nem chama; alerta nos limiares; geração segue com orçamento estourado; falha de
  gravação não afeta a geração. Verificar com `gh issue list --state open --search "[qa] admin-monitoramento-ia-deploy"` vazio
- [ ] 6.2 `security` (tabela sem PII, rota admin) e `devops` (migration nova; `APP_VERSION` no pipeline de deploy,
  sem tocar IAM). Só então `openspec archive`.
