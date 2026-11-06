## Why

Duas issues abertas (#69, #70) descrevem o mesmo ponto fraco: nada reconcilia o estado agendado de uma campanha com
a realidade (scheduler perdido, canal removido), e um post sem destino real pode terminar marcado como enviado.
Evidência verificada em `packages/backend/src/modules/campaigns/` e `.../automation/` nesta branch:

- **#69 — scheduler não reconcilia, campanha quebrada não pausa.** `campaigns.service.ts` `activate` (`:130-149`) e
  `update` (`:101-128`) são os únicos lugares que chamam `campaignQueue.upsertRepeatable`; não há
  `onModuleInit`/`onApplicationBootstrap` em `modules/campaigns` — se o Redis perder os jobs repetíveis (restart,
  `FLUSHALL`, troca de instância), uma campanha `ACTIVE` fica sem scheduler até alguém chamar `update`/`pause`+
  `activate` manualmente. `runOnce` (`:180-194`, via `assertRunnable`) lança `ForbiddenException` para conta
  desativada, assinatura caída, canal desativado ou campanha sem produto aprovado — e `CampaignRunProcessor.process`
  (`:18-37`) não tem handler de falha nem lógica de pausa: a campanha continua dessas falhas a cada tick (mínimo 5
  min, `dto:28`), com até 3 tentativas do BullMQ por tick. `PlanAccessService.assertCanPublish`
  (`plan-access.service.ts:172-198`) conta todo `SalesPost` do mês, sem excluir `FAILED`.
- **#70 — conexão em cascata, post sem alvo vira SENT.** `prisma/schema.prisma`: `SalesPostTarget.connection`
  (`:668`) e `Campaign.connection` (`:573`) são `onDelete: Cascade`. `automation/social-connections.service.ts`
  `remove` (`:76-84`) chama `deleteOwned` (um `deleteMany` direto) sem checar post `SCHEDULED` nem campanha `ACTIVE`
  usando a conexão — a cascata apaga o histórico de `SalesPostTarget` e, pior, apaga a própria `Campaign` (não só
  desativa: a linha some, com seus `CampaignProduct`). Em `sales-posts.service.ts` `dispatch` (`:342-357`),
  `allTargets.every((t) => t.status === 'SENT')` sobre uma lista vazia devolve `true` em JavaScript — se todos os
  alvos de um post sumirem (cascata de uma conexão removida entre agendar e despachar), o post fecha `SENT` sem
  nenhum envio real.

## What Changes

- **Reconciliação no bootstrap (#69).** No `onApplicationBootstrap` do módulo `campaigns`, toda `Campaign` `ACTIVE`
  com `approvalMode !== 'MANUAL'` tem `campaignQueue.upsertRepeatable` chamado de novo — idempotente por
  `schedulerId` (já é como `upsertJobScheduler` funciona hoje), então rodar isso toda subida do processo nunca
  duplica um agendamento.
- **Pausa automática por falha (#69).** `Campaign` ganha `consecutiveFailures Int @default(0)` (migration aditiva).
  No caminho do worker agendado (`CampaignRunProcessor`, `jobId` presente): uma exceção de bloqueio permanente
  (`ForbiddenException`/`BadRequestException` de `assertRunnable`/template sem `{link}`) pausa a campanha
  imediatamente (`status: 'PAUSED'`, `campaignQueue.removeRepeatable`); uma `NotFoundException` de "nenhuma oferta
  elegível agora" não conta como falha (é dependente do catálogo, pode se resolver sozinha); um post que termina
  `FAILED` incrementa `consecutiveFailures`, e ao atingir `CAMPAIGN_PAUSE_AFTER_FAILURES` (env) a campanha também
  pausa. Pausa automática grava `AuditLog` (`CAMPAIGN_AUTO_PAUSED`) e `Notification` para o dono. Um post `SENT`
  zera `consecutiveFailures`. O `run-once` manual (sem `jobId`) nunca pausa a campanha nem mexe no contador — é uma
  ação explícita do dono, não o scheduler.
- **FAILED não conta na quota mensal (#69).** `PlanAccessService.assertCanPublish` passa a contar só `SalesPost` com
  `status` em `SCHEDULED`/`SENT` — a mesma mudança que a change `paginate-lists-and-atomic-plan-quota` (#63) faz na
  mesma função pelo mesmo motivo (excluir `CANCELED`); as duas issues pedem a mesma correção na mesma linha de
  código, então o `WHERE` final (excluir `DRAFT`, `CANCELED` e `FAILED`) é decidido uma única vez — ver `design.md`.
- **Dispatch com 0 alvos nunca vira SENT (#70).** Em `SalesPostsService.dispatch`, a checagem de "todos enviados"
  passa a exigir `allTargets.length > 0`: lista vazia (todo alvo sumiu, ou nunca existiu) fecha o post `FAILED`
  (motivo registrado), nunca `SENT`.
- **Remover conexão não apaga histórico nem campanha (#70).** `SocialConnectionsService.remove` (módulo
  `automation`) passa a checar `SalesPostTarget` `SCHEDULED` e `Campaign` `ACTIVE` que usam a conexão antes de agir:
  havendo um dos dois, a conexão é **desativada** (`isActive: false`) em vez de apagada — ver a decisão registrada em
  `design.md`. `SalesPostTarget.connection` muda de `onDelete: Cascade` para `onDelete: SetNull`
  (`connectionId` passa a nullable): o histórico de envio sobrevive mesmo que a conexão seja removida depois por
  outro caminho. `dispatch` trata um alvo com `connectionId` nulo como falha permanente ("Canal removido"), nunca
  deixando `SCHEDULED` pra sempre.
- **Fora de escopo:** claim atômico de `approve`/`reject`/`dispatch` (change `harden-automation-dispatch-claim-and-
  safety`, #67 — mesmo `dispatch`, aplicado antes desta); cadência por canal, limites de DTO, Discord, auditoria e
  shutdown/sweeper (mesma change, #68/#71/#72/#74/#60); a quota em si e sua atomicidade (change
  `paginate-lists-and-atomic-plan-quota`, #63 — aqui só se registra que `FAILED` sai da contagem, a atomicidade é da
  outra change); o enum `CampaignStatus.FAILED` já existente não é usado por esta change (a pausa automática usa
  `PAUSED`, como a issue pede); mudar `Campaign.connection` para outro `onDelete` que não seja por causa do caso
  `ACTIVE` coberto aqui.

## Capabilities

### New Capabilities

- `campaign-scheduler-reconciliation`: reconciliação do scheduler no bootstrap e pausa automática de campanha por
  falha consecutiva ou bloqueio permanente.
- `social-connection-removal-safety`: remoção de conexão não apaga histórico nem campanha ativa em cascata.

### Modified Capabilities

- `sales-post-lifecycle`: um post sem nenhum alvo nunca fecha `SENT` (requisito adicionado; os existentes não
  mudam).

## Impact

- `packages/backend/src/modules/campaigns/campaigns.module.ts` (novo provider com `OnApplicationBootstrap`),
  `campaigns.service.ts` (classificação de falha, pausa, reset de contador), `queue/campaign-run.processor.ts`.
- `packages/backend/src/modules/automation/social-connections.service.ts` (`remove`),
  `sales-posts.service.ts` (`dispatch`, guarda de lista vazia e de `connectionId` nulo).
- `packages/backend/src/modules/shared/plan-access/plan-access.service.ts` (`assertCanPublish`, WHERE compartilhado
  com a change `paginate-lists-and-atomic-plan-quota`).
- Migration: `Campaign.consecutiveFailures Int @default(0)`; `SalesPostTarget.connectionId` passa a nullable e a FK
  muda para `onDelete: SetNull`. Revisão pelo agente `migrations` antes de aplicar (a segunda é uma mudança de
  constraint sobre uma coluna existente, não só aditiva — ver `design.md`).
- `src/config/env.schema.ts`: `CAMPAIGN_PAUSE_AFTER_FAILURES` (Zod, com default).
- Conflito de merge esperado com `harden-automation-dispatch-claim-and-safety` (mesmo `dispatch` e mesmo
  `social-connections.service.ts` — aplicar essa primeiro) e com `paginate-lists-and-atomic-plan-quota` (mesma
  função `assertCanPublish` — reconciliar o `WHERE` final numa só edição).
