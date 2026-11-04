## ADDED Requirements

### Requirement: Top produtos agrupa por produto e devolve o nome
`GET /analytics/top-products` e `GET /public-api/analytics/top-products` (ambos via `AnalyticsService.getUserTopProducts`)
SHALL somar os cliques de todos os links do dono para o mesmo produto, devolver uma entrada por produto no formato
`{ productId, name, clickCount }`, ordenada por `clickCount` decrescente, limitada a 10 entradas **depois** da soma. Links sem
produto SHALL ser ignorados. O corte SHALL NOT ser aplicado antes de somar por produto.

#### Scenario: Vários links do mesmo produto viram uma linha
- **WHEN** o usuário tem os links `l1` e `l2` do produto `p1` (5 e 4 cliques) e `l3` do produto `p2` (7 cliques)
- **THEN** a resposta é `[{ productId: 'p1', name: <nome de p1>, clickCount: 9 }, { productId: 'p2', name: <nome de p2>, clickCount: 7 }]`

#### Scenario: O corte vem depois da soma
- **WHEN** o usuário tem 11 produtos e um deles tem 3 links com 2 cliques cada, enquanto cada um dos outros 10 tem 1 link com 5 cliques
- **THEN** a resposta tem 10 entradas e o produto de 3 links (6 cliques) está entre elas somado, não cortado por link

#### Scenario: Link sem produto não entra
- **WHEN** um link do usuário tem `productId` nulo e 8 cliques
- **THEN** nenhuma entrada da resposta corresponde a esse link e a resposta não contém `productId` nulo ou indefinido

#### Scenario: Sem cliques
- **WHEN** o usuário não tem links ou nenhum clique
- **THEN** a resposta é `[]` com status 200

### Requirement: Top produtos nunca expõe dados de outro usuário
Toda leitura de `getUserTopProducts` SHALL filtrar por `userId` do token (rota autenticada) ou do dono da chave (rota pública);
nenhum parâmetro da requisição SHALL decidir de quem são os dados, e a consulta de nomes SHALL usar apenas ids de produto
obtidos dos links desse usuário.

#### Scenario: Usuário A não vê produto de B
- **WHEN** o usuário A (links do produto `pA`) e o usuário B (links do produto `pB` com cliques) existem e A chama `GET /analytics/top-products`
- **THEN** a resposta de A só contém `pA`, o `groupBy` de cliques recebe `where: { affiliateLink: { userId: 'A' } }` e a busca de nomes recebe somente `[pA]`

#### Scenario: Chave de API de A não vê produto de B
- **WHEN** a chave de A chama `GET /public-api/analytics/top-products`
- **THEN** `getUserTopProducts` é chamado com o `userId` de A e a resposta só contém produtos dos links de A

### Requirement: A resposta pública de top produtos mantém os campos antigos
A resposta de `getUserTopProducts` SHALL manter `productId` (string) e `clickCount` (number) com o mesmo significado e tipo, e
SHALL apenas acrescentar `name` (string); nenhum campo existente SHALL ser removido ou renomeado, e `PublicAnalyticsController`
SHALL continuar chamando o service com o mesmo contrato (`getUserTopProducts(userId)`, limite padrão do service).

#### Scenario: Campos antigos presentes
- **WHEN** um cliente da API pública lê `GET /public-api/analytics/top-products`
- **THEN** cada item tem `productId` e `clickCount` além de `name`, e `public-analytics.controller.spec.ts` e `public-api.http.spec.ts` seguem passando sem alteração de chamada

#### Scenario: Defeito conhecido corrigido
- **WHEN** `analytics.top-products.qa.spec.ts` roda
- **THEN** o teste que somava links do mesmo produto é um `it` normal (sem `it.failing`) e passa

### Requirement: `GET /activity/me` valida `page` e `limit`
`GET /activity/me` SHALL validar a query por DTO: `page` inteiro de 1 a 100000 (padrão 1) e `limit` inteiro de 1 a 50 (padrão 10).
Valor inválido SHALL responder 400 e nunca chegar ao Prisma. A resposta válida SHALL manter `{ items, meta }` e o filtro `userId`.

#### Scenario: Não numérico responde 400
- **WHEN** o usuário chama `GET /activity/me?limit=abc` ou `GET /activity/me?page=abc`
- **THEN** a resposta é 400 e `auditLog.findMany` não é chamado

#### Scenario: Fracionário e fora da faixa respondem 400
- **WHEN** o usuário chama `GET /activity/me?page=1.5`, `?page=0` ou `?limit=51`
- **THEN** a resposta é 400 em cada caso

#### Scenario: Máximo de `page`
- **WHEN** o usuário chama `GET /activity/me?page=100000`, `?page=100001` e `?page=1e21`
- **THEN** `page=100000` é aceito e `?page=100001` e `?page=1e21` respondem 400, sem chamar `auditLog.findMany`

#### Scenario: Máximo de `limit`
- **WHEN** o usuário chama `GET /activity/me?limit=50` e depois `?limit=51`
- **THEN** `limit=50` é aceito (`take=50`) e `limit=51` responde 400

#### Scenario: Valores válidos e padrões
- **WHEN** o usuário chama `GET /activity/me` sem parâmetros e depois `?page=2&limit=50`
- **THEN** a primeira usa `page=1`, `limit=10` e a segunda usa `skip=50`, `take=50`, ambas com `where.userId` do token

#### Scenario: Testes do defeito conhecido
- **WHEN** `activity.pagination.qa.spec.ts` roda
- **THEN** não resta nenhum `it.failing` e os casos passam

### Requirement: `GET /automation/posts` valida `status` e `limit` e sempre limita a resposta
`GET /automation/posts` SHALL validar a query por `ListSalesPostsQueryDto` (`limit` inteiro de 1 a 50, padrão 50; `status` do enum
`SalesPostStatus`), rejeitar valor inválido ou parâmetro desconhecido com 400, filtrar sempre por `userId` do token, ordenar por
`createdAt` decrescente e aplicar `take` (teto 50) no service.

#### Scenario: `limit` válido
- **WHEN** o usuário chama `GET /automation/posts?limit=5` e tem 8 posts
- **THEN** a resposta tem no máximo 5 posts, os 5 mais recentes, e `findMany` recebe `take: 5`

#### Scenario: `limit` fora da faixa ou não inteiro
- **WHEN** o usuário chama `?limit=51`, `?limit=0`, `?limit=1.5` ou `?limit=abc`
- **THEN** a resposta é 400 em cada caso e `salesPost.findMany` não é chamado

#### Scenario: `status` desconhecido
- **WHEN** o usuário chama `GET /automation/posts?status=FOO`
- **THEN** a resposta é 400; `?status=DRAFT` é aceito e `where` recebe `{ userId, status: 'DRAFT' }`

#### Scenario: Parâmetro desconhecido
- **WHEN** o usuário chama `GET /automation/posts?userId=B`
- **THEN** a resposta é 400 (`forbidNonWhitelisted`) e nenhum dado é lido

#### Scenario: Usuário A não vê posts de B
- **WHEN** o usuário A chama `GET /automation/posts` e existem posts do usuário B
- **THEN** `findMany` recebe `where.userId = 'A'` e a resposta não contém posts de B

#### Scenario: Mais de 50 rascunhos
- **WHEN** o usuário tem 60 posts `DRAFT` e chama `GET /automation/posts?status=DRAFT` sem `limit`
- **THEN** `findMany` recebe `take: 50` com `orderBy: { createdAt: 'desc' }`, e só os 50 mais recentes são devolvidos
