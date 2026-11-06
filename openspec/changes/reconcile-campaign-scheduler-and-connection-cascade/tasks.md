Issues: #69, #70. Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz); do WSL use
`cmd.exe /c "cd /d <caminho> && yarn ..."`. Em cada grupo a ordem é: spec que reproduz a falha e **falha**, depois a
correção. Todos os grupos são do agente `backend`; revisar as migrations do grupo 1 com o agente `migrations` antes
de aplicar — a mudança de `SalesPostTarget.connectionId` para nullable/`SetNull` não é puramente aditiva (ver
`design.md` D2). Aplicar depois de `harden-automation-dispatch-claim-and-safety` (mesmo `dispatch` e mesmo
`social-connections.service.ts`) e reconciliar o `WHERE` de `assertCanPublish` com `paginate-lists-and-atomic-plan-
quota` (ambas tocam a mesma função).

## 1. Schema: consecutiveFailures e SetNull (backend)

- [ ] 1.1 Em `prisma/schema.prisma`: `model Campaign` ganha `consecutiveFailures Int @default(0)` (aditivo). `model
  SalesPostTarget`: `connectionId` passa de `String` para `String?`, e a relação `connection` passa de
  `onDelete: Cascade` para `onDelete: SetNull`. Gerar a migration com `prisma migrate dev`; o SQL deve dropar a FK
  antiga, alterar a coluna para nullable (`ALTER TABLE "SalesPostTarget" ALTER COLUMN "connectionId" DROP NOT
  NULL;`) e recriar a FK com `ON DELETE SET NULL` — sem perda de dados (nenhuma linha precisa de backfill: nenhuma
  tem `connectionId` nulo hoje, a constraint só fica mais permissiva). Revisar com o agente `migrations` (confirmar
  que não há downtime/lock longo esperado — é uma `ALTER COLUMN` e uma troca de constraint de FK, não uma reescrita
  de tabela). Verificar com
  `yarn --cwd packages/backend prisma:generate && yarn --cwd packages/backend type-check`

## 2. Reconciliação do scheduler no bootstrap (backend)

- [ ] 2.1 Criar `campaigns/campaign-scheduler-reconciler.service.spec.ts`: no `onApplicationBootstrap`, com duas
  campanhas `ACTIVE` não-`MANUAL` e uma `PAUSED`, só as duas `ACTIVE` chamam `campaignQueue.upsertRepeatable`; uma
  campanha `ACTIVE` `MANUAL` não chama. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=campaign-scheduler-reconciler` e confirmar que **falha**
  (serviço ainda não existe)
- [ ] 2.2 Criar `CampaignSchedulerReconcilerService` (`campaigns/`) implementando `OnApplicationBootstrap`: busca
  `Campaign.findMany({ where: { status: 'ACTIVE', approvalMode: { not: 'MANUAL' } } })` e chama
  `campaignQueue.upsertRepeatable(id, intervalMinutes)` para cada uma. Registrar no `campaigns.module.ts`.
  Verificar com `yarn --cwd packages/backend test --testPathPattern=campaign-scheduler-reconciler &&
  yarn --cwd packages/backend type-check`

## 3. Pausa automática por falha (backend)

- [ ] 3.1 Em `campaign-run.processor.spec.ts`, cenários de `campaign-scheduler-reconciliation`: `runOnce` lançando
  `ForbiddenException` (canal desativado) pausa na hora; `NotFoundException` de "sem oferta elegível" não pausa nem
  altera o contador; `CAMPAIGN_PAUSE_AFTER_FAILURES` posts `FAILED` seguidos pausam na que atinge o limite; um
  `SENT` no meio zera o contador; `run-once` manual (sem `jobId`, chamado direto no `campaignsService.runOnce`) não
  altera o contador nem pausa mesmo falhando. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=campaign-run.processor` e confirmar que **falham**
- [ ] 3.2 Em `src/config/env.schema.ts`, acrescentar `CAMPAIGN_PAUSE_AFTER_FAILURES: z.coerce.number().int().min(1)
  .default(3)`. Em `campaign-run.processor.ts` (`process`), envolver a chamada a `runOnce` com a classificação de
  `design.md` D4: bloqueio permanente (`ForbiddenException`/`BadRequestException`) pausa na hora
  (`status: 'PAUSED'`, `campaignQueue.removeRepeatable`, `AuditLog` `CAMPAIGN_AUTO_PAUSED`, `Notification`);
  `NotFoundException` não conta; post `FAILED` incrementa `Campaign.consecutiveFailures` e pausa ao atingir o limite
  (mesmos efeitos colaterais); post `SENT` zera o contador. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=campaign-run.processor && yarn --cwd packages/backend type-
  check`

## 4. FAILED fora da quota mensal (backend)

- [ ] 4.1 Em `plan-access.service.spec.ts`, cenário: `assertCanPublish` com `usedThisMonth` baseado só em
  `SalesPost` `SCHEDULED`/`SENT` (um post `FAILED` ou `CANCELED` não conta pro limite). Verificar com
  `yarn --cwd packages/backend test --testPathPattern=plan-access` e confirmar que **falha** (hoje conta todo
  status)
- [ ] 4.2 Em `plan-access.service.ts`, `assertCanPublish`: trocar o `count` por
  `where: { userId, status: { in: ['SCHEDULED', 'SENT'] }, createdAt: {...} }`. **Nota:** esta é a mesma edição que
  `paginate-lists-and-atomic-plan-quota` faz (ela exclui `CANCELED` pela mesma issue #63) — se essa change já tiver
  sido aplicada, só confirmar que o `WHERE` final cobre as duas exclusões (`CANCELED` e `FAILED`) em vez de editar
  de novo. Verificar com `yarn --cwd packages/backend test --testPathPattern=plan-access &&
  yarn --cwd packages/backend type-check`

## 5. Remover conexão desativa em vez de apagar (backend)

- [ ] 5.1 Em `social-connections.service.spec.ts` (módulo `automation`): `remove` com um `SalesPostTarget`
  `SCHEDULED` apontando pra conexão desativa em vez de apagar (`prisma.socialConnection.update` com
  `isActive: false`, nunca `delete`); mesmo teste com `Campaign` `ACTIVE`; `remove` sem nenhum dos dois apaga
  normalmente. Verificar com `yarn --cwd packages/backend test --testPathPattern=social-connections.service` (módulo
  automation) e confirmar que os dois primeiros cenários **falham**
- [ ] 5.2 Em `automation/social-connections.service.ts`, `remove`: antes de `deleteOwned`, checar
  `salesPostTarget.count({ where: { connectionId: id, status: 'SCHEDULED' } })` e
  `campaign.count({ where: { connectionId: id, status: 'ACTIVE' } })`; se algum for maior que 0, chamar
  `updateOwned` com `{ isActive: false }` e devolver uma mensagem indicando desativação; senão, seguir com
  `deleteOwned` como hoje. Verificar com `yarn --cwd packages/backend test --testPathPattern=social-connections
  .service && yarn --cwd packages/backend type-check`

## 6. Dispatch não fecha SENT sem alvo nem retenta alvo sem conexão (backend)

- [ ] 6.1 Em `sales-posts.service.spec.ts`, cenários de `sales-post-lifecycle`: `dispatch` com `allTargets` vazio
  fecha `FAILED`; alvo com `connectionId` nulo vira `FAILED` sem chamar publisher. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=sales-posts.service` e confirmar que **falham** (o `.every()`
  sobre lista vazia hoje devolve `true`)
- [ ] 6.2 Em `sales-posts.service.ts`, `dispatch`: trocar `allTargets.every(...)` por
  `allTargets.length > 0 && allTargets.every(...)`; no mapeamento de alvos reivindicados, tratar `connection === null`
  como falha permanente ("Canal removido") sem chamar `publisherRegistry.resolve`/`publish`. Ajustar
  `POST_SUMMARY_SELECT`/`ADMIN_LOG_SELECT` e os tipos que consomem `connection` para aceitar `null`. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=sales-posts.service && yarn --cwd packages/backend type-check`

## 7. Fechamento (backend)

- [ ] 7.1 Suíte inteira, tipos e lint sem `--fix`. Verificar com
  `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check &&
  yarn --cwd packages/backend lint:check`
- [ ] 7.2 Conferir que a migration do grupo 1 é a única mudança de schema desta change. Verificar com
  `git diff --stat -- packages/backend/prisma`
- [ ] 7.3 Prova em ambiente local com Redis e Postgres: remover uma conexão com post `SCHEDULED` pendente (resposta
  indica desativação, não 500/404); reiniciar o processo com uma campanha `ACTIVE` e confirmar via
  `GET /campaigns/:id` + inspeção da fila que o agendamento voltou. Verificar com os logs anexados ao PR

## Workflow follow-up

`qa` testa a pausa automática derrubando a assinatura do usuário no meio de uma campanha `ACTIVE` e confirma a
`Notification` recebida; `devops` não tem ação além de revisar a migration do grupo 1; reconciliar com
`harden-automation-dispatch-claim-and-safety` e `paginate-lists-and-atomic-plan-quota` antes de arquivar; arquivar
só depois da revisão (`openspec archive`, não pelo `spec-writer`).
