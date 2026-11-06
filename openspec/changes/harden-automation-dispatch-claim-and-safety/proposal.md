## Why

Seis issues abertas (#67, #68, #71, #72, #74, #60) descrevem o mesmo pipeline sem claim atômico, sem cadência por
canal, sem tetos de entrada, com uma lacuna de sanitização restante e sem auditoria nem recuperação de shutdown.
Evidência verificada em `packages/backend/src/modules/automation/` nesta branch (código já inclui a change
`make-sales-post-dispatch-retry-safe` — #58 — mergeada; `dispatch` já isola por alvo e já retenta só falha
transitória):

- **#67 — sem claim atômico.** `sales-posts.service.ts` `approve` (`:136-177`) e `reject` (`:179-199`) leem o post em
  `getOwnedDraft` (status `DRAFT`) e escrevem com `this.prisma.salesPost.updateMany({ where: { id, userId }, ... })` —
  o `where` não inclui `status: 'DRAFT'`. Duas chamadas concorrentes (duas abas, um duplo clique) passam as duas pela
  leitura antes de qualquer escrita, as duas `updateMany` batem com `count === 1` (o filtro não exclui a segunda) e
  **as duas enfileiram** (`approve` chama `dispatchQueue.enqueue(id)` incondicionalmente após o `$transaction`).
  `queue/sales-post-dispatch-queue.service.ts:16-27` (`enqueue`) chama `queue.add(...)` sem `jobId`: nada impede dois
  jobs para o mesmo post. Em `dispatch` (`sales-posts.service.ts:277-368`), os alvos são lidos uma vez
  (`where: { status: 'SCHEDULED' }`) e gravados por `connectionId` sem reconferir o status no momento da escrita —
  dois `dispatch` concorrentes do mesmo post chamam `publish` duas vezes no mesmo canal real antes que qualquer um
  grave o resultado.
- **#68 — sem intervalo mínimo por canal.** `campaigns.service.ts` `runOnce` (`:180-335`, chamado também por
  `POST /campaigns/:id/run-once` sem `jobId`, `campaigns.controller.ts:47-50`) não compara com a última publicação da
  campanha. `sales-posts.service.ts` `create` (`:58-95`) não tem cadência por canal. O único teto é
  `PlanAccessService.assertCanPublish` (mensal); `plan-access.service.ts:186-189`: `limit == null` devolve sem
  checar nada — `Plan.maxPublicationsPerMonth` é `null` no seed do tier `ENTERPRISE` (sem teto algum).
- **#71 — DTOs sem limite, fan-out sem teto.** `dto/create-sales-post.dto.ts`: `message` sem `@MaxLength`;
  `connectionIds` sem `@ArrayMaxSize` nem `@ArrayUnique` (ids duplicados fazem o `findMany` de `create` (`:66-73`)
  devolver menos linhas que `dto.connectionIds.length` e responder 404 em vez de 400). `dto/create-social-connection
  .dto.ts`: `label` e `credential` sem `@MaxLength`. `dispatch` roda `Promise.all` (`:301-324`) sobre todos os alvos
  sem teto de concorrência.
- **#72 — já corrigido na maior parte; falta o Discord.** Ao ler o código (evidência da auditoria estava
  desatualizada): `content/utils/render-template.ts` `renderTemplate` **já** devolve texto puro (comentário na linha
  84-89 cita a própria issue #72) e `publishers/telegram.publisher.ts` **já** escapa HTML só ali
  (`escapeTelegramHtml`, `:28-30`). O que falta: `publishers/discord.publisher.ts` (`:36-50`) monta o payload sem
  `allowed_mentions`, então `@everyone`/`@here`/menção de role no texto da oferta pinga o canal inteiro.
- **#74 — falha final silenciosa, sem auditoria.** `queue/sales-post-dispatch.processor.ts` e
  `campaigns/queue/campaign-run.processor.ts` não têm `@OnWorkerEvent('failed')`: depois das tentativas, só resta
  `removeOnFail: { count: 50 }` no Redis. `dispatch` só loga a linha final (`:359`), nunca por alvo.
  `grep auditLog packages/backend/src/modules/automation` não bate em `social-connections.service.ts` nem em
  `sales-posts.service.ts` (o módulo irmão `modules/social-connections/social-connections.service.ts` já grava
  `SOCIAL_CONNECTION_CREATED/UPDATED/REVOKED`, nomes que reaproveitamos). `sales-posts.controller.ts:27-33`
  (`admin/logs`) recebe `platform`/`status` como `@Query()` sem DTO nem `@IsEnum`: valor inválido chega cru ao
  Prisma.
- **#60 — sem shutdown gracioso nem recuperação.** `grep enableShutdownHooks src` não bate em nada; `main.ts`
  (`:12-95`) nunca chama. `create`/`approve` gravam o post `SCHEDULED` e só depois chamam
  `dispatchQueue.enqueue` (`:92`, `:174`); se o Redis falhar nesse meio-tempo, o post fica `SCHEDULED` sem job. Não
  há `@Cron`/`@Interval`/scheduler repetível além do de campanhas, e `SalesPost.scheduledAt` (`schema.prisma:647`)
  nunca é lido em `src` — nada reconcilia um post `SCHEDULED` órfão.

## What Changes

- **Claim atômico (#67).** `approve`/`reject` passam a comparar-e-trocar: `updateMany({ where: { id, userId, status:
  'DRAFT' }, data: {...} })`; `count !== 1` vira `ConflictException` (409) — quem perde a corrida não enfileira.
  `enqueue` ganha `jobId` determinístico (`sales-post-dispatch:<salesPostId>`), tornando um segundo enqueue do mesmo
  post um no-op do BullMQ. `dispatch` ganha claim por alvo (nova coluna `SalesPostTarget.claimedAt`, compare-and-set
  por linha, liberado ao gravar o resultado, com TTL de segurança para claim de worker morto) e um retorno antecipado
  quando `salesPost.status !== 'SCHEDULED'` — nunca toca alvo fora de `SCHEDULED`.
- **Cadência por canal (#68).** `PlanAccessService.assertPublishCadence(userId, connectionIds, minIntervalSeconds)`
  novo: olha o `SalesPostTarget` mais recente (`SENT`/`SCHEDULED`) de cada conexão. `SalesPostsService.create` chama
  com um intervalo fixo (env `SALES_POST_MIN_CHANNEL_INTERVAL_SECONDS`, Zod). `CampaignsService.runOnce` chama só
  quando `jobId` é ausente (disparo manual via `run-once`; o worker agendado nunca é afetado), com
  `campaign.intervalMinutes * 60` como intervalo. Sem teto diário/por hora novo para `maxPublicationsPerMonth = null`
  — decisão registrada em `design.md`.
- **Limites de entrada e teto de fan-out (#71).** `@MaxLength` em `message`/`label`/`credential`;
  `@ArrayMaxSize`/`@ArrayUnique` em `connectionIds`. `dispatch` processa os alvos em lotes de tamanho fixo (sem nova
  dependência) em vez de um `Promise.all` sem teto. Decisão registrada: quota continua por `SalesPost` (não por
  alvo) nesta change — ver `design.md`.
- **Discord sem menção ampla (#72).** `discord.publisher.ts` envia `allowed_mentions: { parse: [] }`. Specs de
  regressão confirmam o que já está certo (texto puro de `renderTemplate`, escape só no Telegram) sem redeclarar a
  capability pendente de sync da change `make-sales-post-dispatch-retry-safe`.
- **Auditoria e log por alvo (#74).** `@OnWorkerEvent('failed')` nos dois processors, logando `correlationId`,
  `salesPostId`/`campaignId` e `attemptsMade` — nunca `error.message` nem `job.data` além do id. `dispatch` loga uma
  linha por alvo (`platform`, `connectionId`, `success`, `retryable`). `AuditLog` em
  `automation/social-connections.service.ts` (criar, rotacionar credencial, remover) e em `approve`/`reject` de
  `SalesPostsService`, com os nomes de ação já usados pelo módulo irmão
  (`SOCIAL_CONNECTION_CREATED/UPDATED/REVOKED`). `admin/logs` ganha `AdminLogsQueryDto` com `@IsEnum`.
- **Shutdown e recuperação (#60).** `main.ts` chama `app.enableShutdownHooks()`. `create`/`approve` protegem o
  `enqueue`: falha vira `FAILED` (post + alvos) numa mesma operação, com `ServiceUnavailableException` (503) para o
  chamador. Um sweeper reenfileira (via `dispatchQueue.enqueue`, agora idempotente pelo `jobId` do #67) todo
  `SalesPost` `SCHEDULED` mais velho que `SALES_POST_SWEEP_AFTER_MINUTES`, agendado como job repetível do próprio
  BullMQ (mesmo padrão de `CampaignQueueService.upsertRepeatable`, sem nova dependência).
- **Fora de escopo:** quota mensal atômica e qual status conta pra quota (change `paginate-lists-and-atomic-plan-quota`,
  #63 — `assertPublishCadence` é independente da contagem mensal: um é "não antes de N segundos/minutos por canal",
  o outro é "não mais que L por mês"; nenhum dos dois substitui o outro, e `assertCanPublish` não muda nesta change);
  pausa automática de campanha e reconciliação do scheduler no bootstrap (change
  `reconcile-campaign-scheduler-and-connection-cascade`, #69); remoção de conexão e post sem alvo (mesma change,
  #70); paginação e índice de `SalesPost` (#62); TikTok Shop (change `harden-tiktok-shop-oauth-and-callback`, #73);
  novos publishers ou canais; mudar o formato de resposta das rotas existentes.

## Capabilities

### New Capabilities

- `plan-publish-cadence`: intervalo mínimo por canal em post manual e `run-once` manual, independente da quota
  mensal.
- `sales-post-input-limits`: limites de tamanho nos DTOs de post e conexão, teto de concorrência no fan-out do
  dispatch.
- `automation-audit-logging`: log de falha final dos dois processors sem vazar credencial/corpo de resposta, log por
  alvo do dispatch, `AuditLog` de conexão e de aprovação/rejeição, validação de `admin/logs`.
- `automation-dispatch-resilience`: shutdown gracioso, tratamento de falha de enqueue, sweeper idempotente de posts
  `SCHEDULED` órfãos.

### Modified Capabilities

- `sales-post-lifecycle`: `approve`/`reject` ganham claim atômico (compare-and-set); perder a corrida é uma
  transição recusada, não um estado inconsistente.
- `sales-post-publishing`: claim por alvo no dispatch (nunca publica um alvo fora de `SCHEDULED`, nunca duas vezes no
  mesmo alvo em disparos concorrentes, nunca processa post fora de `SCHEDULED`), `jobId` determinístico no enqueue, e
  o `allowed_mentions` do Discord (requisito novo; os requisitos já cobertos pela change `make-sales-post-dispatch-
  retry-safe` — ainda não sincronizada em `openspec/specs/` — não são redeclarados aqui).

## Impact

- `packages/backend/src/modules/automation/sales-posts.service.ts` (`approve`, `reject`, `dispatch`, `create`),
  `sales-posts.controller.ts` (`admin/logs`), `social-connections.service.ts`, `queue/sales-post-dispatch-queue
  .service.ts`, `queue/sales-post-dispatch.processor.ts`, `dto/create-sales-post.dto.ts`,
  `dto/create-social-connection.dto.ts`, novo `dto/admin-logs-query.dto.ts`, `publishers/discord.publisher.ts`.
- `packages/backend/src/modules/campaigns/campaigns.service.ts` (`runOnce`, só o trecho de cadência manual),
  `campaigns/queue/campaign-run.processor.ts` (`@OnWorkerEvent('failed')`).
- `packages/backend/src/modules/shared/plan-access/plan-access.service.ts` (`assertPublishCadence` novo).
- `packages/backend/src/main.ts` (`enableShutdownHooks`).
- `packages/backend/src/config/env.schema.ts`: `SALES_POST_MIN_CHANNEL_INTERVAL_SECONDS`,
  `SALES_POST_SWEEP_AFTER_MINUTES` (Zod, com default).
- Migration: `SalesPostTarget.claimedAt DateTime?` (nullable, aditiva — ver `design.md`). Revisão pelo agente
  `migrations` antes de aplicar.
- Conflito de merge esperado com a change `reconcile-campaign-scheduler-and-connection-cascade` (ambas editam
  `sales-posts.service.ts` `dispatch` e `automation/social-connections.service.ts`) e com a change
  `harden-tiktok-shop-oauth-and-callback` (guarda de 400 em `sales-posts.service.ts`/`campaigns.service.ts` `create`)
  — aplicar em sequência (esta change primeiro, pela ordem de dependência das issues) e reconciliar.
