## Why

Duas issues abertas (#62, #63) descrevem o mesmo tipo de problema em pontos diferentes: consultas sem paginação que
crescem sem teto, e uma checagem de quota que lê e escreve sem proteção contra concorrência. Evidência verificada em
`packages/backend/src/modules/` nesta branch:

- **#62 — listas sem paginação, índice ausente.** `campaigns.service.ts` `findAll` (`:89-95`),
  `affiliate-links.service.ts` `findAll` (`:82-90`) e `support.service.ts` `findAll` (`:63-69`) não têm `take`/`skip`
  nem parâmetro de página — devolvem a tabela inteira do usuário numa única resposta.
  `sales-posts.service.ts` `findAll` (`:97-104`) já tem `take` (via `ListSalesPostsQueryDto.limit`, já validado com
  `@IsInt`/`@Min`/`@Max`) mas não tem `skip`/`page` — só a primeira página é alcançável. O `status` de
  `ListSalesPostsQueryDto` **já** tem `@IsEnum(SalesPostStatus)` (evidência da auditoria estava desatualizada nesse
  ponto: a validação de status do `GET /automation/posts` já existe; o `admin/logs` sem validação é a issue #74,
  tratada na change `harden-automation-dispatch-claim-and-safety`). `prisma/schema.prisma`: `model SalesPost` só tem
  `@@index([userId])` (`:655`), enquanto a quota mensal (`plan-access.service.ts:191-193`) e qualquer filtro por
  `status`/`createdAt` nessa lista fazem um scan maior do que precisariam.
- **#63 — quota de publicação sem lock.** `plan-access.service.ts` `assertCanPublish` (`:172-198`) conta
  `salesPost` e devolve; quem chama (`sales-posts.service.ts:59-60`, `campaigns.service.ts:401`) cria o post depois,
  numa chamada separada, sem transação nem lock entre a contagem e a criação — duas requisições concorrentes podem
  ler a mesma contagem (abaixo do limite) e as duas criarem, estourando o limite do plano.
  `affiliate-links.service.ts` `create` (`:41-68`) tem exatamente o mesmo padrão com
  `assertCanGenerateAffiliateLink` — confirmado ao ler o código (a issue marcava isso como "não verificado").

## What Changes

- **Paginação com teto nas quatro listas (#62).** `campaigns`, `affiliate-links` e `support` ganham um
  `List*QueryDto` com `page`/`limit` (mesmo padrão de `activity/dto/get-activity-query.dto.ts`: `@Type(() =>
  Number)`, `@IsInt`, `@Min`, `@Max`), e os services passam a devolver `{ items, meta: { total, page, limit,
  totalPages } }`. `sales-posts` ganha `page` no `ListSalesPostsQueryDto` existente (o `status` já validado não
  muda). Resposta de hoje (array solto) muda para `{ items, meta }` nas quatro — fora de escopo adaptar o frontend
  nesta change (o backend entrega a rota primeiro, como a própria issue pede).
- **Índice composto em SalesPost (#62).** `@@index([userId])` é substituído por `@@index([userId, createdAt])` —
  cobre tanto a lista por `userId` isolado (prefixo do composto) quanto a ordenação por `createdAt` que todas as
  listas já fazem. Sem Postgres real neste sandbox: a migration é escrita manualmente seguindo o padrão SQL das
  migrations existentes em `prisma/migrations/` (ver `design.md`), e validada por `prisma validate`/`prisma format`/
  `prisma migrate diff` (sem precisar de um banco rodando), revisada pelo agente `migrations` antes de aplicar num
  ambiente com Postgres de verdade.
- **Quota atômica via lock de linha (#63).** `PlanAccessService` ganha `withUserQuotaLock(userId, fn)`: abre uma
  transação, trava a linha de `User` (`SELECT ... FOR UPDATE`) e só então roda `fn` — contagem e criação do recurso
  ficam dentro da mesma transação/lock, então duas chamadas concorrentes para o mesmo usuário são serializadas (a
  segunda só conta depois que a primeira terminou de criar). `SalesPostsService.create` e
  `CampaignsService.runOnce` (caminho que cria `SalesPost`) e `AffiliateLinksService.create` passam a usar esse
  wrapper em vez de chamar `assertCanPublish`/`assertCanGenerateAffiliateLink` soltos antes de criar.
- **Quais status contam para a quota mensal (#63).** `assertCanPublish` passa a contar só `SalesPost` com `status`
  em `SCHEDULED`/`SENT` — exclui `DRAFT` (rascunho não aprovado da `SEMI_AUTOMATIC`) e `CANCELED` (mínimo pedido pela
  issue). A exclusão de `FAILED` é a mesma mudança que a issue #69 pede na mesma linha (change
  `reconcile-campaign-scheduler-and-connection-cascade`) — decidida uma vez só, ver `design.md`.
- **Fora de escopo:** mudar o formato de resposta que o frontend consome sem combinar o contrato antes (a rota nova
  entrega `{ items, meta }`, mas o frontend não é adaptado nesta change); paginação de `admin/logs` ou de listas
  administrativas (não citadas pela issue); qualquer limite novo em `Plan` (a quota em si não muda de valor, só fica
  atômica e com o `WHERE` corrigido); o restante do pipeline de automação (claim, cadência, DTOs, auditoria —
  `harden-automation-dispatch-claim-and-safety`; cascata de conexão e scheduler — `reconcile-campaign-scheduler-and-
  connection-cascade`; TikTok Shop — `harden-tiktok-shop-oauth-and-callback`).

## Capabilities

### New Capabilities

- `list-pagination`: paginação com teto, uniforme nas quatro listas de usuário (`sales-posts`, `campaigns`,
  `affiliate-links`, `support`), e o índice composto que as sustenta.
- `plan-publish-quota`: quota mensal de publicação (e de geração de link de afiliado) atômica sob concorrência, com
  os status que contam para o cálculo.

## Impact

- `packages/backend/src/modules/automation/sales-posts.service.ts` (`findAll`, `create`),
  `dto/list-sales-posts-query.dto.ts` (campo `page`).
- `packages/backend/src/modules/campaigns/campaigns.service.ts` (`findAll`, criação de `SalesPost` em `runOnce`),
  novo `dto/list-campaigns-query.dto.ts`.
- `packages/backend/src/modules/affiliate-links/affiliate-links.service.ts` (`findAll`, `create`), novo
  `dto/list-affiliate-links-query.dto.ts`.
- `packages/backend/src/modules/support/support.service.ts` (`findAll`), novo
  `dto/list-support-tickets-query.dto.ts`.
- `packages/backend/src/modules/shared/plan-access/plan-access.service.ts` (`withUserQuotaLock`,
  `assertCanPublish`, `assertCanGenerateAffiliateLink`).
- Migration: `SalesPost`: `@@index([userId])` → `@@index([userId, createdAt])`. Revisão pelo agente `migrations`.
- Conflito de merge esperado com `reconcile-campaign-scheduler-and-connection-cascade` (mesma `assertCanPublish`,
  mesma exclusão de status) — reconciliar o `WHERE` final numa só edição, qualquer que seja a ordem de aplicação.
