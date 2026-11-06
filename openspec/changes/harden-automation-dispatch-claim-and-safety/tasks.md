Issues: #67, #68, #71, #72, #74, #60. Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz); do WSL use
`cmd.exe /c "cd /d <caminho> && yarn ..."`. Em cada grupo a ordem é: spec que reproduz a falha e **falha**, depois a
correção. Fixtures sintéticas: nenhuma credencial real em teste ou log. Todos os grupos são do agente `backend`;
revisar o schema com o agente `migrations` antes de aplicar a migration do grupo 1.

Ordem: claim (#67) primeiro — é a base para o resto. Cadência (#68), limites de entrada (#71) e Discord (#72) depois,
em paralelo conceitualmente mas em grupos sequenciais aqui. Auditoria (#74) audita o que os grupos anteriores
mudaram, por isso vem depois deles. Shutdown/sweeper (#60) por último de todos: o sweeper reenfileira com base no
estado consistente que o claim do grupo 2 cria.

## 1. Schema: claim por alvo (backend)

- [ ] 1.1 Em `prisma/schema.prisma`, `model SalesPostTarget`: acrescentar `claimedAt DateTime?` (nullable, aditivo).
  Rodar `prisma migrate dev` localmente para gerar `prisma/migrations/<timestamp>_sales_post_target_claimed_at/
  migration.sql` com o `ALTER TABLE "SalesPostTarget" ADD COLUMN "claimedAt" TIMESTAMP(3);`. Revisar com o agente
  `migrations` (coluna nullable, sem backfill, sem lock de tabela). Verificar com
  `yarn --cwd packages/backend prisma:generate && yarn --cwd packages/backend type-check`

## 2. Claim atômico em approve/reject (backend)

- [ ] 2.1 Em `sales-posts.service.spec.ts`, acrescentar os cenários de `sales-post-lifecycle`: duas aprovações
  concorrentes do mesmo post (simular com duas chamadas que leem o mesmo estado antes de qualquer escrita — mockar
  `prisma.$transaction`/`updateMany` para devolver `count: 0` na segunda chamada), aprovação depois de rejeição
  concorrente, rejeição depois de aprovação concorrente. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=sales-posts.service` e confirmar que os três cenários novos
  **falham** contra o código atual (o `where` de `approve`/`reject` ainda não inclui `status: 'DRAFT'`)
- [ ] 2.2 Em `sales-posts.service.ts`, `approve` e `reject`: acrescentar `status: 'DRAFT'` ao `where` do `updateMany`
  de `salesPost` (o de `salesPostTarget` já é escopado por `salesPostId`, que só existe se o post for o certo);
  trocar o `throw new NotFoundException` do `count !== 1` por `ConflictException` (post não está mais em `DRAFT`).
  Verificar com `yarn --cwd packages/backend test --testPathPattern=sales-posts.service`

## 3. jobId determinístico no enqueue (backend)

- [ ] 3.1 Em `queue/sales-post-dispatch-queue.service.spec.ts` (criar se não existir), cenário: `enqueue` chamado
  duas vezes para o mesmo `salesPostId` passa o mesmo `jobId` nas duas chamadas de `queue.add` (mock do `Queue`).
  Verificar com `yarn --cwd packages/backend test --testPathPattern=sales-post-dispatch-queue` e confirmar que
  **falha** (hoje `queue.add` não recebe `jobId`)
- [ ] 3.2 Em `queue/sales-post-dispatch-queue.service.ts`, `enqueue`: acrescentar
  `jobId: \`sales-post-dispatch:${salesPostId}\`` às opções do `queue.add`. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=sales-post-dispatch-queue`

## 4. Claim por alvo e guarda de status no dispatch (backend)

- [ ] 4.1 Em `sales-posts.service.spec.ts`, acrescentar os cenários de `sales-post-publishing`: dispatch chamado com
  post `CANCELED` ou `DRAFT` (nenhum `publish` chamado), dois `dispatch` concorrentes do mesmo post reivindicando
  alvos diferentes (mock de `updateMany` do claim devolvendo `count: 0` pro alvo já reivindicado), claim expirado
  sendo reivindicado de novo, e processamento em lotes (mock de 7 alvos com tamanho de lote 5, confere duas chamadas
  de `Promise.all`/duas "ondas"). Verificar com `yarn --cwd packages/backend test --testPathPattern=sales-posts
  .service` e confirmar que os cenários de claim e de guarda de status **falham** contra o código atual
- [ ] 4.2 Em `sales-posts.service.ts`, `dispatch`: logo após ler `salesPost`, retornar cedo (log + return) se
  `salesPost.status !== 'SCHEDULED'`. Antes de chamar `publish` em cada alvo, reivindicar com `updateMany({ where: {
  id: target.id, status: 'SCHEDULED', OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(Date.now() -
  CLAIM_TTL_MS) } } ] }, data: { claimedAt: new Date() } })`, pulando o alvo se `count !== 1`. Processar os alvos
  reivindicados em lotes de `DISPATCH_BATCH_SIZE` (constante, 5) em vez de um `Promise.all` só. No `$transaction`
  que grava o resultado, incluir `claimedAt: null` para cada alvo processado. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=sales-posts.service && yarn --cwd packages/backend type-check`

## 5. Cadência por canal (backend)

- [ ] 5.1 Em `plan-access.service.spec.ts`, cenários de `plan-publish-cadence`: `assertPublishCadence` lança quando
  há `SalesPostTarget` `SENT`/`SCHEDULED` recente numa das conexões; não lança quando todas as conexões estão livres.
  Em `sales-posts.service.spec.ts` e `campaigns.service.spec.ts`, cenários: `create`/`run-once` manual chamam
  `assertPublishCadence` e propagam o erro; `run-once` com `jobId` (worker) não chama. Verificar com
  `yarn --cwd packages/backend test --testPathPattern="plan-access|sales-posts.service|campaigns.service"` e
  confirmar que **falham**
- [ ] 5.2 Em `src/config/env.schema.ts`, acrescentar `SALES_POST_MIN_CHANNEL_INTERVAL_SECONDS: z.coerce.number()
  .int().min(0).default(60)` (Zod, com default); documentar em `.env.example`. Em `plan-access.service.ts`,
  implementar `assertPublishCadence(userId, connectionIds, minIntervalSeconds)`. Em `sales-posts.service.ts`,
  `create`: chamar antes de criar o post. Em `campaigns.service.ts`, `runOnce`: chamar só quando `jobId` for
  `undefined`, com `campaign.intervalMinutes * 60`. Verificar com
  `yarn --cwd packages/backend test --testPathPattern="plan-access|sales-posts.service|campaigns.service" &&
  yarn --cwd packages/backend type-check`

## 6. Limites de entrada nos DTOs (backend)

- [ ] 6.1 Specs de DTO (`create-sales-post.dto.spec.ts`, `create-social-connection.dto.spec.ts` — criar se não
  existirem, usando `class-validator`'s `validate()`): mensagem acima do limite, `connectionIds` acima do teto,
  `connectionIds` com duplicata, `label`/`credential` acima do limite. Verificar com
  `yarn --cwd packages/backend test --testPathPattern="create-sales-post.dto|create-social-connection.dto"` e
  confirmar que **falham**
- [ ] 6.2 Em `dto/create-sales-post.dto.ts`: `@MaxLength(4096)` em `message` (mesmo teto de texto do Telegram);
  `@ArrayMaxSize(20)` e `@ArrayUnique()` em `connectionIds`. Em `dto/create-social-connection.dto.ts`:
  `@MaxLength(100)` em `label`, `@MaxLength(8192)` em `credential` (e em `UpdateSocialConnectionDto`). Verificar com
  `yarn --cwd packages/backend test --testPathPattern="create-sales-post.dto|create-social-connection.dto" &&
  yarn --cwd packages/backend type-check`

## 7. Discord sem menção ampla (backend)

- [ ] 7.1 Em `publishers/discord.publisher.spec.ts`, cenário: mensagem com `@everyone`/`@here` resulta em payload
  enviado ao webhook contendo `allowed_mentions: { parse: [] }`. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=discord.publisher` e confirmar que **falha**
- [ ] 7.2 Em `publishers/discord.publisher.ts`, acrescentar `allowed_mentions: { parse: [] }` ao corpo enviado.
  Verificar com `yarn --cwd packages/backend test --testPathPattern=discord.publisher`

## 8. Auditoria e logs (backend)

- [ ] 8.1 Specs: `sales-post-dispatch.processor.spec.ts` e `campaign-run.processor.spec.ts` — job falho dispara
  `@OnWorkerEvent('failed')` e o log não contém um token presente em `error.message` de teste; `sales-posts.service
  .spec.ts` — log por alvo (`jest.spyOn(logger, 'log')`) e `AuditLog` em `approve`/`reject`; `social-connections
  .service.spec.ts` (módulo `automation`) — `AuditLog` em `create`, rotação de credencial e `remove`; `sales-posts
  .controller.spec.ts` ou e2e — `admin/logs` com `platform`/`status` inválidos devolve 400. Verificar com
  `yarn --cwd packages/backend test --testPathPattern="sales-post-dispatch.processor|campaign-run.processor|
  sales-posts.service|social-connections.service"` e confirmar que **falham**
- [ ] 8.2 Implementar `@OnWorkerEvent('failed')` nos dois processors (log de `correlationId`, id da entidade,
  `attemptsMade`, `error.name` — nunca `error.message` nem `job.data` além do id). Acrescentar log por alvo em
  `dispatch`. Acrescentar `AuditLog` em `approve`/`reject` (`SalesPostsService`) e em `create`/rotação de credencial/
  `remove` (`automation/social-connections.service.ts`, ações `SOCIAL_CONNECTION_CREATED/UPDATED/REVOKED`). Criar
  `dto/admin-logs-query.dto.ts` com `@IsOptional() @IsEnum(SocialPlatform) platform?` e
  `@IsOptional() @IsEnum(SalesPostStatus) status?`; trocar os `@Query()` crus do `admin/logs` por
  `@Query() query: AdminLogsQueryDto`. Verificar com
  `yarn --cwd packages/backend test --testPathPattern="sales-post-dispatch.processor|campaign-run.processor|
  sales-posts|social-connections.service" && yarn --cwd packages/backend type-check`

## 9. Shutdown gracioso e recuperação (backend)

- [ ] 9.1 Specs: `main.ts` não tem um spec de unidade típico — cobrir com um teste de integração leve que confirma
  `app.enableShutdownHooks` foi chamado (spy no `NestFactory`/`INestApplication`), ou checar via
  `grep enableShutdownHooks packages/backend/src/main.ts`. Em `sales-posts.service.spec.ts`: `create`/`approve` com
  `dispatchQueue.enqueue` mockado para rejeitar — post e alvos terminam `FAILED`, chamada lança erro claro. Novo
  `sweeper.service.spec.ts`: posts `SCHEDULED` órfãos (mais velhos que o limiar) são reenfileirados; posts recentes
  não; rodar duas vezes não duplica (mock de `dispatchQueue.enqueue` contando chamadas e `jobId`). Verificar com
  `yarn --cwd packages/backend test --testPathPattern="sales-posts.service|sweeper"` e confirmar que os cenários de
  enqueue-falho e de sweeper **falham**
- [ ] 9.2 Em `main.ts`, chamar `app.enableShutdownHooks()` depois de `NestFactory.create`. Em `sales-posts.service
  .ts`, envolver as chamadas de `dispatchQueue.enqueue` em `create`/`approve` num `try/catch`: no `catch`, marcar
  post e alvos `FAILED` (mensagem clara) e lançar `ServiceUnavailableException`. Em `src/config/env.schema.ts`,
  acrescentar `SALES_POST_SWEEP_AFTER_MINUTES: z.coerce.number().int().min(1).default(15)`. Criar um
  `SalesPostSweepService` (`automation/queue/`) com `onApplicationBootstrap` que chama
  `sweepQueue.upsertJobScheduler('sales-post-sweep', { every: ... }, ...)` (mesmo padrão de
  `CampaignQueueService.upsertRepeatable`) e um processor que busca `SalesPost` `SCHEDULED` mais velhos que
  `SALES_POST_SWEEP_AFTER_MINUTES` e chama `dispatchQueue.enqueue(id)` para cada um. Verificar com
  `yarn --cwd packages/backend test --testPathPattern="sales-posts.service|sweeper" &&
  yarn --cwd packages/backend type-check`

## 10. Fechamento (backend)

- [ ] 10.1 Suíte inteira, tipos e lint sem `--fix`. Verificar com
  `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check &&
  yarn --cwd packages/backend lint:check`
- [ ] 10.2 Conferir que a única mudança de schema é a coluna `claimedAt` (sem `maxPublicationsPerMonth`, sem novo
  enum, sem mudança em `Campaign`/`SocialConnection` — essas pertencem a outras changes). Verificar com
  `git diff --stat -- packages/backend/prisma`
- [ ] 10.3 Prova em ambiente local com Redis e Postgres (`docs/DEVELOPMENT.md`): duas requisições `PATCH approve`
  paralelas para o mesmo post — uma 200, uma com erro de conflito; `GET /automation/posts/admin/logs?status=lixo`
  devolve 400. Verificar com os logs anexados ao PR (credenciais ofuscadas) e `curl` dos dois casos

## Workflow follow-up

`qa` repete 10.3 com concorrência real (`ab`/`autocannon` ou duas abas) e testa o sweeper derrubando o Redis no meio
de um disparo; `devops` revisa a migration do grupo 1 e o novo job repetível de sweep (memória/TTL no Redis, ver
change `fix-prod-compose-runtime` se Redis precisar de ajuste de política); reconciliar com
`reconcile-campaign-scheduler-and-connection-cascade` (mesmo `dispatch` e mesmo `social-connections.service.ts`) e
com `harden-tiktok-shop-oauth-and-callback` (guarda de 400 nos mesmos `create`) antes de arquivar; arquivar só depois
da revisão (`openspec archive`, não pelo `spec-writer`).
