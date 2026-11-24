## Why

Publicar é recurso pago (BR-PUB-003): criar um post exige plano com `automaticModeEnabled`. Pelo painel isso vale,
porque `PlanFeatureGuard` (`automation/guards/plan-feature.guard.ts`) chama `PlanAccessService.hasAutomationAccess` nas
rotas `/automation/posts` e `/automation/connections`. Pelo bot do Telegram não vale. Verificado em `develop`
(`83f2bb5`):

- `telegram-bot/telegram-product-wizard.service.ts:439` (`onDivulgarMessage`) chama `SalesPostsService.create`
  direto, sem passar por guard nenhum (guard só roda em rota HTTP).
- `SalesPostsService.create` só chama `assertUserActive` e `assertCanPublish`. `assertCanPublish`
  (`shared/plan-access/plan-access.service.ts:312`) confere **assinatura válida e cota mensal**, e seleciona apenas
  `maxPublicationsPerMonth`: **não olha `automaticModeEnabled`**.
- O wizard é o único chamador de `SalesPostsService.create` fora de controller. Logo, um usuário com assinatura válida
  num plano **sem** automação publica pelo `/divulgar` o que o painel lhe nega.

Isso é a lacuna 1 de BR-PUB-003 (P0), que o catálogo lista como "`/divulgar` do Telegram publica sem plano de
automação". Falta também o cenário de teste "plano sem automação usa `/divulgar` → recusado".

Severidade MÉDIA (receita, não vazamento): quem sente é o dono do produto, que entrega de graça o recurso que cobra.

## What Changes

- O bot recusa `/divulgar` para quem não tem `hasAutomationAccess`, **antes** de listar links ou guardar estado, com
  mensagem que diz o motivo e aponta o painel (mesmo critério e mesmo texto-base do `PlanFeatureGuard`).
- O passo final do fluxo (`onDivulgarMessage`) confere de novo antes de criar o post: o plano pode ter vencido ou
  mudado entre o início e o fim da conversa, e é este ponto que de fato impede a publicação.
- Sem mudança de schema, de variável de ambiente, de valor comercial nem de plano. A regra já existe (BR-PUB-003); só
  passa a valer por este caminho.
- Fora de escopo, e **não** decidido aqui: o composer (`POST /sales-posts/compose`) publicar sem `hasAutomationAccess`
  (política em aberto, ligada à contradição BR-CAMP-009). As outras duas lacunas que o doc de regras listava (cota
  contando rascunho e não atômica; `approve` sem revalidar) já estavam resolvidas no código (#63, #208): o doc foi
  corrigido neste PR.

## Capabilities

### New Capabilities
- `telegram-divulgar-plan-gate`: publicar pelo bot do Telegram exige o mesmo plano com automação que o painel exige.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de bots -->

## Impact

- `packages/backend/src/modules/telegram-bot/telegram-product-wizard.service.ts` (+ `PlanAccessService` no construtor),
  `telegram-product-wizard.service.spec.ts`, `telegram-bot.module.ts` (importar `PlanAccessModule`).
- `docs/business-rules/SOCIAL_CHANNELS.md` (BR-PUB-003) e `BUSINESS_RULES_CATALOG.md`: lacuna 1 sai da lista, no mesmo PR.
- Sem migration, sem dependência nova. Wiring de módulo não é coberto por teste unitário com mock: a tarefa de
  fechamento roda o e2e de boot do `AppModule`.
