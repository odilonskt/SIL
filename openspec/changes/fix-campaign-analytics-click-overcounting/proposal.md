## Why

`packages/backend/src/modules/analytics/analytics.service.ts` tem dois bugs de contagem no analytics de campanhas,
confirmados lendo o código (issue #61):

1. **Overview super-conta cliques.** `getCampaignsOverview` (~L364-421) carrega todos os `SalesPost` das campanhas do
   usuário com `findMany` sem `take` (~L376-379), e pra cada campanha soma `clicksByLinkId.get(post.affiliateLinkId)`
   **uma vez por post** (~L405-408). Só que `runOnce` em `campaigns/campaigns.service.ts` (~L232-238, 234)
   deliberadamente reaproveita o mesmo `affiliateLinkId` já existente do usuário para todo post daquele produto na
   campanha — só o `targetId` embutido na URL (`shortUrlFor`) muda, não o link. Resultado: N posts com o mesmo link
   fazem os cliques daquele link serem somados N vezes.
2. **Overview e detalhe divergem pro mesmo dado.** `getCampaignAnalytics` (~L423-462) pega os `affiliateLinkId` dos
   posts (~L440-442, sem dedup explícito) e usa `prisma.affiliateLinkClick.count({ where: { affiliateLinkId: { in:
   linkIds } } })` — o Prisma conta linhas de `AffiliateLinkClick` que casam o filtro, não multiplica por repetição no
   array `in`, então o detalhe já soma cada clique uma vez. O overview, por fazer a soma em JS por post, super-conta;
   logo overview e detalhe podem devolver números diferentes pra mesma campanha (overview > detalhe quando há posts
   repetidos no mesmo link).
3. **Publicações contadas em memória sem limite.** Tanto overview quanto detalhe fazem `findMany` sem `take` em
   `salesPost` e contam `publications`/`failedPublications` filtrando o array em JS (`.filter(status === 'SENT')
   .length` etc.), em vez de agregação no banco. Campanhas usam `intervalMinutes` com `@Min(5)`
   (`campaigns/dto/create-campaign.dto.ts:28`), ou seja, ~288 posts/dia por campanha — sem paginação essa consulta
   cresce sem limite.

Quem sente: qualquer usuário com mais de um post no mesmo produto/campanha (o caso comum, já que `runOnce` roda a cada
`intervalMinutes`), e qualquer código que compare overview com detalhe esperando o mesmo número.

## What Changes

- `getCampaignsOverview` deduplica cliques por `affiliateLinkId` distinto por campanha, nunca soma o mesmo link mais
  de uma vez por causa de múltiplos posts apontando pra ele.
- A contagem de cliques a partir de uma lista de `affiliateLinkId` é extraída para um método privado compartilhado
  (ex.: `countClicksForLinks(linkIds: string[])`), usado tanto por `getCampaignsOverview` quanto por
  `getCampaignAnalytics`, eliminando a divergência entre os dois.
- `publications` e `failedPublications`, em ambos os métodos, passam a vir de agregação no banco
  (`prisma.salesPost.groupBy({ by: [.... , 'status'] })` ou `count` por status), não de `findMany` + `.filter(...)
  .length` em array carregado em memória.
- A obtenção dos `affiliateLinkId` distintos por campanha (pro overview, que cobre várias campanhas de uma vez) deixa
  de depender de um `findMany` sem `take` que retorna uma linha por post; usa agregação (`groupBy` por
  `campaignId`+`affiliateLinkId`, ou equivalente) cujo resultado é limitado pelo número de combinações distintas, não
  pelo volume total de posts.
- **Fora de escopo** (registrado, não incluído nesta change): retenção/expiração de linhas de `AffiliateLinkClick` —
  isso é tratado pela change já existente `harden-api-keys-and-pii-retention`. Esta change não mexe no schema, em
  paginação de endpoints de listagem de posts, nem em `getAffiliateLinkAnalytics`/`getUserTopProducts`/
  `getUserClicksByMarketplace` (que já usam `groupBy` corretamente e não apresentam o bug).

## Capabilities

### New Capabilities
- `campaign-analytics`: as contagens de cliques e publicações por campanha (visão geral e detalhe) são computadas por
  agregação no banco, cada clique contado uma única vez por link distinto, com overview e detalhe sempre consistentes
  entre si para o mesmo dado.

### Modified Capabilities
<!-- nenhuma: openspec/specs/ não tem capability de analytics hoje -->

## Impact

- `packages/backend/src/modules/analytics/analytics.service.ts`: `getCampaignsOverview`, `getCampaignAnalytics`, novo
  método privado compartilhado de contagem de cliques.
- `packages/backend/src/modules/analytics/analytics.service.spec.ts`: testes novos/atualizados cobrindo o cenário de
  deduplicação e a paridade overview/detalhe.
- Sem migration, sem variável de ambiente nova, sem mudança de rota/DTO público.
