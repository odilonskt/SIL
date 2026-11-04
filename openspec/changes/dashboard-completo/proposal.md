# Proposal

## Why

O `/dashboard` já existe e já usa dados reais, mas tem defeitos que o usuário comum sente e dois que afetam dados
escopados por usuário e a API pública:

- **Nove requisições a cada 30 s em vez de três.** `hooks/useAnalytics.ts` guarda estado local e é montado por
  `RealTimeStats`, `MarketplaceBreakdown` e `TopProducts`: cada instância faz `GET /analytics/stats`,
  `/analytics/clicks-by-marketplace` e `/analytics/top-products` e roda o seu próprio `setInterval` de 30 s. Os três
  componentes também renderizam `null` até o `useEffect` do gate `mounted` rodar.
- **Falha vira "vazio".** `MarketplaceBreakdown` e `TopProducts` ignoram `error`: com a API fora, mostram "Nenhum clique
  registrado ainda" e "Os produtos mais clicados aparecerão aqui". `RealTimeStats` mostra o erro, mas sem retry.
- **Top produtos errado.** `AnalyticsService.getUserTopProducts` (`analytics.service.ts:152`) agrupa por `affiliateLinkId` e
  aplica `take: limit` **antes** de somar por produto: um produto com vários links aparece repetido, subcontado, e pode
  ficar de fora do top. Devolve só `{ productId, clickCount }`, então a tela mostra "Produto abc12345" e o UUID. O subtítulo
  "Produtos mais clicados neste mês" mente: não existe filtro de período. O defeito já está registrado em
  `analytics.top-products.qa.spec.ts` como `it.failing`.
- **`GET /activity/me` sem validação.** `activity.controller.ts` faz `Number(page)`/`Number(limit)` direto da query: `?page=abc`
  vira `NaN` e chega ao Prisma (500); `page=1.5` vira `skip` fracionário. Registrado em `activity.pagination.qa.spec.ts`
  (`it.failing`).
- **Sem visão de automação.** Quem automatiza posts não vê, na visão geral, o pipeline nem os posts recentes, embora
  `GET /automation/pipeline-summary` e `GET /automation/posts` existam.
- **Sem tipos no cliente.** As três chamadas de analytics são inline no hook; `lib/api.ts` só tem o cliente axios e helpers
  de URL.

Quem sente: o usuário afiliado (número e nome errados, falso "vazio") e o dono (API pública e rotas escopadas por usuário
mudam de shape ou ganham entrada não validada).

## What Changes

- **Backend, top produtos**: `GET /analytics/top-products` (e, pelo mesmo service, `GET /public-api/analytics/top-products`)
  agrupa por produto, soma os cliques de todos os links do dono, ordena, corta no limite **depois** de somar e devolve
  `{ productId, name, clickCount }`. O campo `name` é só adicionado; `productId` e `clickCount` ficam como estão. Toda leitura
  continua com o `userId` do token/chave. Links sem produto não entram. O `it.failing` vira `it`.
- **Backend, atividade**: `GET /activity/me` passa a validar `page` (inteiro de 1 a 100000) e `limit` (inteiro 1 a 50) por DTO
  `class-validator`; valor inválido responde 400. Padrões `page=1`, `limit=10` mantidos. Os dois `it.failing` viram testes
  normais.
- **Backend, posts de automação**: `GET /automation/posts` valida `limit` (inteiro 1 a 50, padrão 50) e `status` (enum) por
  `ListSalesPostsQueryDto`; 400 para valor inválido ou parâmetro desconhecido; `where` sempre por `userId`; ordem `createdAt`
  decrescente; `take` no service.
- **Frontend, uma busca por refresh**: um único provider (`AnalyticsProvider`) montado em `dashboard/page.tsx` faz as 3
  requisições uma vez por ciclo de 30 s e entrega o estado aos três componentes; `useAnalytics()` passa a ler esse contexto.
  O gate `mounted` é removido.
- **Frontend, erros**: `MarketplaceBreakdown`, `TopProducts` e `RealTimeStats` mostram `ui/load-error` com "Tentar novamente"
  (que refaz a busca única) e anunciam carregando/vazio/erro em `ui/live-region`. Erro nunca é mostrado como vazio.
- **Frontend, top produtos**: mostra `name`; subtítulo sem "neste mês".
- **Frontend, automação**: um bloco novo "Automação" na visão geral, sem `AutomationPipelineDiagram` nem magicui, com os
  quatro números de `GET /automation/pipeline-summary` e os 5 posts mais recentes de `GET /automation/posts`. Plano sem a
  feature (403 do `PlanFeatureGuard`) mostra aviso com link para `/settings/billing`, não erro.
- **Frontend, cliente tipado**: `getUserStats`, `getClicksByMarketplace`, `getTopProducts`, `getAutomationPipelineSummary`,
  `getSalesPosts` e `getMyActivity` em `lib/api.ts`, com os tipos exportados; o hook e os componentes passam a usá-las.
- **Textos**: o que o dashboard mostra passa a vir de um namespace `Dashboard` nos 7 `messages/*.json`, com teste de paridade
  (es, ja, ko, zh e ar com revisão nativa pendente, como nas changes anteriores).
- **Fora de escopo**: série temporal de cliques e endpoint para ela; conversão e receita (ficam `null` de propósito, sem
  postback do marketplace); reaproveitar `GET /analytics/dashboard` (é global e só `ADMIN`/`ANALYST`: nunca para o usuário
  comum); filtro de período; paginação com cursor/página em `GET /automation/posts` (só `limit` e `status`, ver abaixo); pausar o polling com a aba oculta; remover
  `react-query` v3 (issue #255); mexer em `src/app/minimal-ui-source.test.ts`; a landing.

## Capabilities

### New Capabilities
- `dashboard-analytics-api`: top produtos por produto com nome, escopado por usuário e compatível com a API pública; paginação
  validada de `/activity/me`.
- `dashboard-overview`: busca única por refresh, estados de erro com retry, top produtos com nome, bloco de automação, cliente
  tipado e textos nos 7 idiomas.

### Modified Capabilities
Nenhuma (nenhum spec arquivado cobre analytics, atividade ou dashboard).

## Impact

- Backend: `packages/backend/src/modules/analytics/{analytics.service,analytics.top-products.qa.spec,analytics.service.spec,public-analytics.controller.spec}.ts`;
  `modules/activity/{activity.controller,activity.service,activity.pagination.qa.spec}.ts` e DTO novo em `modules/activity/dto/`;
  `modules/automation/{sales-posts.controller,sales-posts.service,sales-posts.find-all.spec}.ts` e `automation/dto/list-sales-posts-query.dto.ts`.
  Sem migração, sem env.
- Frontend: `src/app/dashboard/page.tsx`, `src/hooks/useAnalytics.ts` (+ `analytics-provider`), `src/components/dashboard/{real-time-stats,marketplace-breakdown,top-products}.tsx`
  e componente novo do bloco de automação, `src/components/profile/activity-feed.tsx` (só passa a usar `getMyActivity`),
  `src/lib/api.ts`, `messages/*.json`, `src/i18n/messages.test.ts`. `src/components/automations/dynamic-dashboard.tsx`
  importa o tipo `UserStats` do hook: o export continua.
- Docs: `docs/PUBLIC_API.md` (campo `name` em top-products), se descrever a resposta.

## Riscos

- **Árvore suja**: `feat/sil-brand-a11y` tem 73+ arquivos modificados (landing, marca SIL, mensagens). Antes de editar, cada
  executor roda `git status --short` nos arquivos do dashboard e em `messages/*.json`; os `messages/*.json` já estão
  modificados, então só se acrescenta o namespace `Dashboard`, sem reformatar. Nenhum commit mistura landing e dashboard.
- **API pública**: mudança de shape em rota consumida por chave de API. Regra: só adicionar campos; teste de contrato em
  `public-analytics.controller.spec.ts`.
- **Guarda de minimalismo**: `minimal-ui-source.test.ts` exige que a visão geral não contenha `AutomationPipelineDiagram`
  (`MAX_OVERVIEW_MAGICUI_MODULES = 1` fica intacto). Por isso o bloco novo é um componente próprio, sem magicui.
- **`GET /automation/posts` passa a ter teto**: antes devolvia todos os posts do usuário. Agora `ListSalesPostsQueryDto` valida
  `limit` (1 a 50, padrão 50) e `status` (enum `SalesPostStatus`), com `take` no service. Impacto: `pending-posts-section.tsx`
  chama `status=DRAFT` sem `limit` e passa a ver só os 50 rascunhos mais recentes (os mais antigos somem da lista até que os
  recentes sejam aprovados ou descartados). Se isso incomodar, abrir change própria para paginar. O dashboard corta em 5 no cliente.
- A change `harden-credential-crypto-and-config` não é dependência (não toca credenciais).
