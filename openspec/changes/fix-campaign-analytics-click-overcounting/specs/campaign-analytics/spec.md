## ADDED Requirements

### Requirement: Cliques por campanha contados uma vez por link distinto
`getCampaignsOverview` SHALL contar os cliques de uma campanha uma única vez por `affiliateLinkId` distinto associado
a ela, e NUNCA multiplicar essa contagem pelo número de `SalesPost` que reaproveitam o mesmo link.

#### Scenario: Múltiplos posts no mesmo link não multiplicam os cliques
- **WHEN** uma campanha tem 3 `SalesPost` todos com o mesmo `affiliateLinkId` ("link-1"), e existem 10
  `AffiliateLinkClick` com `isBot: false` para "link-1"
- **THEN** `getCampaignsOverview` devolve `clicks: 10` para essa campanha (nunca 30) — verificável por um teste
  unitário em `analytics.service.spec.ts` que mocka `salesPost` com 3 entradas no mesmo `affiliateLinkId` e
  `affiliateLinkClick.groupBy`/`count` devolvendo 10, e asserta `result.campaigns[0].clicks === 10`

### Requirement: Overview e detalhe usam a mesma contagem de cliques
A contagem de cliques a partir de uma lista de `affiliateLinkId` SHALL ser feita por uma única implementação
compartilhada, usada tanto por `getCampaignsOverview` quanto por `getCampaignAnalytics`, de forma que os dois métodos
NUNCA divirjam para o mesmo conjunto de dados.

#### Scenario: Overview e detalhe concordam para a mesma campanha
- **WHEN** o cenário de 3 `SalesPost` no mesmo `affiliateLinkId` com 10 `AffiliateLinkClick` (`isBot: false`) é
  consultado tanto por `getCampaignsOverview` quanto por `getCampaignAnalytics` para essa campanha
- **THEN** os dois devolvem `clicks: 10` — verificável por um teste unitário que chama os dois métodos com o mesmo
  mock de dados e compara os valores retornados

#### Scenario: A contagem de cliques é uma função só, não duas implementações
- **WHEN** o código de `analytics.service.ts` é lido (ou um teste espiona o `AnalyticsService`)
- **THEN** existe um único método (privado ou utilitário) responsável por transformar uma lista de `affiliateLinkId`
  em uma contagem de cliques, e tanto `getCampaignsOverview` quanto `getCampaignAnalytics` chamam esse método em vez
  de reimplementar a soma — verificável por um teste que espiona esse método (`jest.spyOn`) e confirma que foi
  chamado pelos dois fluxos

### Requirement: Publicações e falhas contadas por agregação no banco
`getCampaignsOverview` e `getCampaignAnalytics` SHALL obter `publications` (status `SENT`) e `failedPublications`
(status `FAILED`) por agregação no banco (`prisma.salesPost.groupBy` por `status`, ou `count` por status), e NUNCA por
`findMany` seguido de `.filter(...).length` em array carregado por inteiro em memória.

#### Scenario: Contagem de publicações via agregação, não via array filtrado
- **WHEN** uma campanha tem posts com status `SENT` e `FAILED` em quantidades conhecidas
- **THEN** um teste unitário mocka `prisma.salesPost.groupBy` (ou `count`) com os totais por status e asserta que
  `result.publications`/`result.failedPublications` batem com esses totais, e que o teste NÃO depende de
  `salesPost.findMany` devolver uma linha por post para a contagem

### Requirement: Overview não depende de carregar todas as linhas de post para contar
`getCampaignsOverview` SHALL obter a lista de `affiliateLinkId` distintos por campanha (necessária para a contagem de
cliques) por agregação (ex.: `prisma.salesPost.groupBy` por `campaignId` e `affiliateLinkId`), cujo resultado é
limitado ao número de combinações distintas, e NÃO por um `findMany` sem `take` que devolve uma linha por `SalesPost`
das campanhas do usuário.

#### Scenario: Nenhuma consulta de posts sem agregação para fins de contagem
- **WHEN** `getCampaignsOverview` é chamado para um usuário com campanhas e múltiplos posts por campanha
- **THEN** um teste unitário asserta que a consulta usada para obter status e links distintos por campanha é
  `prisma.salesPost.groupBy` (ou equivalente agregado), e que, se `salesPost.findMany` ainda for chamado em algum
  ponto, não é usado para computar `publications`, `failedPublications` ou os `affiliateLinkId` usados na contagem de
  cliques
