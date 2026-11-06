## ADDED Requirements

### Requirement: As quatro listas de usuário aceitam page/limit com teto
`GET /automation/posts`, `GET /campaigns`, `GET /affiliate-links` e `GET /support/tickets` (lista do próprio usuário,
não a visão de admin) SHALL aceitar `page` e `limit` como query params validados (`@IsInt`, `@Min(1)`, `@Max`), com
um teto máximo de `limit` por rota. Omitir `page`/`limit` SHALL continuar funcionando (primeira página, limite
padrão). A resposta SHALL ter o formato `{ items: [...], meta: { total, page, limit, totalPages } }`.

#### Scenario: Segunda página de campanhas
- **WHEN** `GET /campaigns?page=2&limit=10` e o usuário tem mais de 10 campanhas
- **THEN** a resposta traz as campanhas da posição 11 em diante, com `meta.page === 2`

#### Scenario: limit acima do teto é recusado
- **WHEN** qualquer uma das quatro rotas recebe `limit` maior que o teto configurado para ela
- **THEN** a API devolve 400

#### Scenario: Sem parâmetros, comportamento continua
- **WHEN** qualquer uma das quatro rotas é chamada sem `page`/`limit`
- **THEN** a API devolve a primeira página com o limite padrão, no formato `{ items, meta }`

#### Scenario: Conta com muitos registros não trava numa resposta gigante
- **WHEN** um usuário tem milhares de `SalesPost`/`Campaign`/`AffiliateLink`/`SupportTicket`
- **THEN** cada resposta de listagem contém no máximo `limit` itens (nunca a tabela inteira)

### Requirement: SalesPost tem índice composto por userId e createdAt
`model SalesPost` SHALL ter `@@index([userId, createdAt])` em vez de só `@@index([userId])`, cobrindo tanto a
consulta por `userId` isolado quanto a ordenação por `createdAt` que toda listagem já faz.

#### Scenario: Migration aplicada sem drift
- **WHEN** `prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma
  --script` roda depois da migration do índice
- **THEN** não há diferença entre as migrations aplicadas e o schema atual
