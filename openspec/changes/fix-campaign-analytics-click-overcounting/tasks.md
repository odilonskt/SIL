# Tasks

Executor: `backend`.

## 1. Teste que reproduz a falha hoje

- [x] 1.1 Em `packages/backend/src/modules/analytics/analytics.service.spec.ts`, adicionar um teste em
  `getCampaignsOverview` que mocka 3 `SalesPost` com o mesmo `affiliateLinkId` ("link-1") numa campanha, e 10 cliques
  (via mock de `affiliateLinkClick.groupBy`/`count`) para "link-1" com `isBot: false`, e asserta
  `result.campaigns[0].clicks === 10`. Rodar ANTES da correção e confirmar que falha (overview soma 30 hoje, não 10).
  Verificar com `yarn --cwd packages/backend test --testPathPattern=analytics -t "contados uma vez"` mostrando falha
  antes do passo 2

## 2. Corrigir a deduplicação no overview

- [x] 2.1 Em `getCampaignsOverview` (`analytics.service.ts` ~L364-421), trocar a soma por post
  (`campaignPosts.reduce(...)`) por uma contagem que usa o conjunto de `affiliateLinkId` distintos por campanha, sem
  somar o mesmo link mais de uma vez por posts repetidos. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=analytics -t "contados uma vez"` passando

## 3. Extrair contagem de cliques num helper compartilhado

- [x] 3.1 Criar um método privado em `AnalyticsService` (ex.: `countClicksForLinks(linkIds: string[]): Promise<number>`)
  que recebe uma lista de `affiliateLinkId` e devolve a contagem de `AffiliateLinkClick` com `isBot: false` para esses
  links (via `prisma.affiliateLinkClick.count` ou `groupBy`), e usar esse método tanto em `getCampaignsOverview`
  quanto em `getCampaignAnalytics` no lugar das duas implementações atuais. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=analytics -t "mesma contagem"` passando (overview e detalhe
  devolvendo o mesmo valor para o mesmo cenário) e `yarn --cwd packages/backend type-check` sem erros

## 4. Agregação para publicações e para os links distintos do overview

- [x] 4.1 Em `getCampaignAnalytics` e `getCampaignsOverview`, trocar o cálculo de `publications`/`failedPublications`
  (hoje `posts.filter(status === ...).length`) por agregação no banco (`prisma.salesPost.groupBy` por `status`, com
  `campaignId` quando for o overview, ou `count` por status). Verificar com
  `yarn --cwd packages/backend test --testPathPattern=analytics -t "agregação"` passando
- [x] 4.2 Em `getCampaignsOverview`, trocar o `findMany` sem `take` em `salesPost` (usado hoje para status e
  `affiliateLinkId`) por uma consulta agregada que devolva os pares `campaignId`+`affiliateLinkId` distintos (ex.:
  `prisma.salesPost.groupBy({ by: ['campaignId', 'affiliateLinkId'], ... })`), usados tanto para montar a lista de
  links distintos por campanha (task 2) quanto para alimentar o helper do passo 3. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=analytics -t "sem agregação"` passando

## 5. Validação final

- [x] 5.1 Rodar a suíte completa do módulo e o type-check. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=analytics` (todos os testes passando, incluindo
  `analytics.coupons.spec.ts` e `analytics.top-products.qa.spec.ts`, que não devem quebrar) e
  `yarn --cwd packages/backend type-check` sem erros

## Workflow follow-up

`verifier` roda 5.1 de forma independente; `qa` confirma overview e detalhe batendo no ambiente real antes de
considerar a issue #61 resolvida; arquivar a change só após revisão (`openspec archive`).
