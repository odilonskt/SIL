Neste ambiente o `yarn` da raiz exige Node 22 (`engines`); use `yarn --cwd packages/backend ...` ou o binário direto.
Em toda correção a ordem é: teste que reproduz a falha e **falha**, depois a correção, depois `security-review`.

## 1. Gate de plano no `/divulgar` (backend)

- [x] 1.1 Em `telegram-product-wizard.service.spec.ts`, injetar um `PlanAccessService` falso (`hasAutomationAccess`, `true` por padrão no `beforeEach`) e acrescentar os cenários de `telegram-divulgar-plan-gate`: plano sem automação não abre o fluxo, plano perdido no último passo não cria o post, erro ao consultar o plano não cria o post, plano válido segue igual. Verificar com `yarn --cwd packages/backend test --testPathPattern=telegram-product-wizard` e **confirmar que os cenários de recusa FALHAM** contra o código atual (registrar quais falharam no PR)
- [x] 1.2 Em `telegram-product-wizard.service.ts`, receber `PlanAccessService` e conferir `hasAutomationAccess` no início de `startDivulgar` e imediatamente antes de `salesPosts.create` em `onDivulgarMessage`; em `telegram-bot.module.ts`, importar `PlanAccessModule`. Verificar com `yarn --cwd packages/backend test --testPathPattern=telegram-product-wizard && yarn --cwd packages/backend type-check` passando
- [x] 1.3 Rodar `security-review` sobre o diff dos itens 1.1 e 1.2 (foco: nenhum caminho do bot chega a `SalesPostsService.create` sem a checagem; a checagem usa o `userId` do vínculo, nunca um id vindo da mensagem). Verificar com o relatório sem achado de severidade média ou alta em aberto

- [x] 1.4 Teste HTTP do serviço principal, com a cadeia real de login e plano (`JwtAuthGuard`, `JwtStrategy`, `PlanFeatureGuard`, `PlanAccessService`, `SalesPostsController`) e só o banco simulado: `automation/sales-posts.plan-gate.http.spec.ts`, 5 rotas × estados de assinatura. Verificar com `yarn --cwd packages/backend test --testPathPattern=sales-posts.plan-gate` (41 passam) e dois controles negativos executados: sem o `@UseGuards(PlanFeatureGuard)` da criação, 4 testes falham; com `hasAutomationAccess` ignorando a flag do plano, 6 falham

## 2. Fechamento (backend e docs)

- [x] 2.1 Rodar o e2e de boot do `AppModule` (a fiação do `PlanAccessModule` no módulo do bot não é coberta por teste com mock): `bash scripts/ci-agent.sh e2e`. Verificar com o teste de rota protegida (401) passando; o de `/status` falha sem Redis, é esperado
- [ ] 2.2 (parcial: `ci-agent backend` rodou `tsc`, ESLint dos arquivos alterados e os testes relacionados, verdes; falta a suíte inteira) Rodar a suíte do backend, tipos e lint sem `--fix`. Verificar com `yarn --cwd packages/backend test --maxWorkers=1 && yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check`
- [x] 2.3 Atualizar BR-PUB-003 em `docs/business-rules/SOCIAL_CHANNELS.md` (tirar a lacuna 1, renumerar, acrescentar o teste existente, tirar "Faltam: FREE usa `/divulgar` → recusado") e a linha correspondente em `BUSINESS_RULES_CATALOG.md`. O status continua `parcial`: sobra a lacuna do composer (decisão de produto, não decidida aqui); as lacunas antigas de cota e `approve` já estavam resolvidas no código. Verificar com `grep -n "divulgar" docs/business-rules/BUSINESS_RULES_CATALOG.md`

## Workflow follow-up

`qa` repete os cenários contra um bot de teste real (usuário em plano sem automação envia `/divulgar`; usuário em plano com automação publica num canal de teste), o que exige um token de bot e um canal de teste que este ambiente não tem. Arquivar a change só depois da revisão (`openspec archive`).
