## Why

O envio de um post de venda não é seguro para retry: um erro lançado durante o envio deixa posts duplicados em canais
que já publicaram ou um post preso em `SCHEDULED`, e falhas transitórias (rede, 429, 5xx) nunca são retentadas. Quem
sente: o usuário com vários canais por post (um canal cai e os outros duplicam ou perdem o resultado) e quem tem
campanha automática (o post fica `SCHEDULED` para sempre e o canal nunca recebe a mensagem). Verificado em
`packages/backend/src/modules/` (issue #58):

- `automation/sales-posts.service.ts:294-311` (`dispatch`) roda os alvos em `Promise.all`. Um throw de
  `credentialCrypto.decrypt` ou de qualquer `publish()` rejeita tudo antes do `$transaction` que grava o resultado
  (`:313-326`): os canais que já publicaram ficam `SCHEDULED` no banco e o retry do BullMQ publica neles de novo
  (duplicata).
- 9 dos 13 publishers não têm `try/catch` em volta de `JSON.parse` e `fetch`: `whatsapp`, `x`, `instagram`, `line`,
  `notion`, `postiz`, `vk`, `wechat`, `weibo`. Só `telegram` e `discord` tratam erro. `saas-feed` e `tiktok-shop` não
  fazem I/O.
- Falha normal devolve `{ success: false }`; o dispatch grava `FAILED` e retorna (`:319`, `:333-340`) sem lançar, então
  o `attempts: 3` com backoff exponencial de `automation/queue/sales-post-dispatch-queue.service.ts:20-25` nunca roda
  para falha transitória.
- `campaigns/campaigns.service.ts:206-236` cria o `SalesPost` e só depois publica (`:253-257`). Num retry do BullMQ do
  mesmo job, o `P2002` em `:222-233` devolve o post existente como `deduped` sem publicar: se a primeira tentativa
  morreu entre criar e publicar, o post fica `SCHEDULED` para sempre. Hoje o `decrypt` e o `publish` de `:253-257`
  também podem lançar nesse ponto.
- O `attempts: 3` de `campaigns/queue/campaign-queue.service.ts:28` (fila `campaign-runs`) é o retry que alimenta o
  `deduped`.

## What Changes

- **Publishers nunca lançam.** Todo publisher com I/O (`telegram`, `discord`, `whatsapp`, `x`, `instagram`, `line`,
  `notion`, `postiz`, `vk`, `wechat`, `weibo`) devolve `{ success: false }` em erro de rede, JSON inválido na
  credencial e resposta não-JSON. `SocialPublishResult` ganha `retryable?: boolean`: `true` para erro de rede, `429` e
  `5xx`; ausente para credencial inválida e demais `4xx`. As mensagens de erro novas são textos fixos (nunca o corpo
  da resposta nem `error.message` de terceiros), compatível com a change `block-ssrf-in-channel-integrations`. Um
  helper compartilhado em `publishers/` classifica o status HTTP; cada publisher ganha um `*.publisher.spec.ts`.
- **Dispatch isolado por alvo.** `SalesPostsService.dispatch` resolve cada alvo com `try/catch` (equivalente a
  `Promise.allSettled`): `decrypt` que falha ou `publish` que lança viram falha permanente daquele alvo, e o resultado
  de todos os alvos é salvo mesmo se um canal lançar.
- **Retry só do que é transitório.** Alvo com falha transitória fica `SCHEDULED` (com `errorMessage`) enquanto
  restarem tentativas, e o job lança `RetryableDispatchError` para o BullMQ retentar; o dispatch só processa alvos
  `SCHEDULED`, então alvos `SENT` nunca são reenviados e alvos `FAILED` (permanentes) nunca são retentados. Na última
  tentativa (`attemptsMade + 1 >= attempts`, informado pelo processor) os alvos ainda pendentes viram `FAILED` e o
  post fecha como `FAILED`. Falha permanente fica `FAILED` sem lançar. Sem migração: o estado `SCHEDULED` do alvo é o
  marcador de "ainda vale tentar".
- **`runOnce` retoma post `deduped` ainda `SCHEDULED`.** No `P2002`, se o post existente (buscado também por
  `userId`) está `SCHEDULED` e a campanha é automática, `runOnce` publica com a mensagem do post existente e fecha o
  status; post `SENT`/`FAILED`/`DRAFT`/`CANCELED` continua devolvido como `deduped` sem publicar. `decrypt` e `publish`
  de `runOnce` passam a ser protegidos: erro vira `FAILED` do post em vez de deixá-lo `SCHEDULED`.
- **Fora de escopo:** timeouts de HTTP nos `fetch` (issue própria); recuperação de posts órfãos já presos em
  `SCHEDULED` (issue própria); retry de falha transitória dentro de `runOnce` (campanha que falha por 5xx fica
  `FAILED`, como hoje); mudança de schema Prisma, de env ou de limites de plano; novos publishers ou integrações;
  sanitização do conteúdo dos erros de terceiros (change `block-ssrf-in-channel-integrations`).

## Capabilities

### New Capabilities

- `sales-post-publishing`: contrato dos publishers (nunca lançam, classificam erro transitório), isolamento por alvo
  no dispatch, retry só de alvos transitórios e retomada de post `deduped` em `runOnce`.

### Modified Capabilities

- `sales-post-lifecycle`: o post permanece `SCHEDULED` enquanto há retry pendente e só vira `FAILED` quando as
  tentativas se esgotam ou todas as falhas são permanentes (requisito adicionado; os existentes não mudam).

## Impact

- `packages/backend/src/modules/automation/publishers/*.publisher.ts` (11 publishers, novo helper e 11 specs) e
  `social-publisher.interface.ts`.
- `packages/backend/src/modules/automation/sales-posts.service.ts` (`dispatch`),
  `queue/sales-post-dispatch.processor.ts` (passa `isLastAttempt`), novo `RetryableDispatchError`, e os specs
  `sales-posts.service.spec.ts` e do processor.
- `packages/backend/src/modules/campaigns/campaigns.service.ts` (`runOnce`) e `campaigns.service.spec.ts`.
- Sem migração, sem env novo, sem rota nova. Rotas e escopo por `userId` inalterados; limites de plano continuam em
  `PlanAccessService` (nenhuma consulta nova a `Plan`/`Subscription`).
- Conflito provável de merge com `block-ssrf-in-channel-integrations` e `fix-cross-user-data-exposure`, que também
  editam publishers, `dispatch` e `runOnce`: aplicar em sequência e reconciliar as mensagens de erro.
