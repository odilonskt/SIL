# schema.prisma: models, enums, relações, índices

Fontes (v7):
- https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/models
- https://www.prisma.io/docs/orm/reference/prisma-schema-reference (Schema API, v7)
- https://www.prisma.io/docs/orm/prisma-schema/data-model/relations/referential-actions (v7)
- https://www.prisma.io/docs/orm/prisma-schema/data-model/indexes (v7)

Aviso: a URL sem `/v7/` de "models" serviu a página do Prisma ORM 8 (`contract.prisma`). Use a URL com `/orm/v7/`.

## Models e campos (página de models, v7)
- `?` torna o campo opcional, `[]` torna lista; a página diz que não dá para combinar os dois (lista opcional não existe).
- `@id` em um campo; `@@id([a, b])` é ID composto (relacional; MongoDB não suporta). No client o campo se chama `firstName_lastName`; `@@id(name: "fullName", fields: [...])` troca o nome.
- `@default`: valores estáticos, listas ou funções como `now()`, `uuid()`, `cuid()`, `autoincrement()`. Não vale em campo de relação.
- `@unique` em um campo; `@@unique([a, b])` composto, aceita `name` opcional. Em `@@unique` todos os campos precisam ser obrigatórios. `@unique` aceita campo opcional (vários NULL são permitidos em banco relacional).
- `@updatedAt` (DateTime): o Prisma Client preenche se você não passar valor; é feito no Prisma, não no banco. Um `update` com `data` vazio não muda o valor.
- `@map` renomeia coluna (e valor de enum); `@@map` renomeia tabela (e enum).
- A página de models não mostra a sintaxe do `where` para unique composto no client.

## Enums
- Bloco `enum Role { USER ADMIN }`, usado como tipo com `@default(USER)`. Nome: começa com letra, `[A-Za-z][A-Za-z0-9_]*`, singular, PascalCase.
- PostgreSQL e MySQL suportam enum nativamente; SQL Server não.
- Valores renomeados no banco: `ADMIN @map("admin")`, `@@map("_Role")`.
- CONFLITO entre páginas: a referência do schema diz que "na v7 e posteriores" o enum TypeScript gerado usa os valores mapeados (`Role.ADMIN` vale `"admin"`); a página de upgrade diz que a mudança foi revertida e os valores gerados usam os nomes do schema, como na v6. Teste antes de depender.

## Referential actions (v7)
- Definidas em `@relation(fields, references, onDelete, onUpdate)`; viram constraints de foreign key.
- Ações: `Cascade`, `Restrict`, `NoAction` (varia por banco), `SetNull` (só relação opcional), `SetDefault` (exige `@default` no campo escalar).
- Padrão sem ação: `onDelete` = `SetNull` (relação opcional) ou `Restrict` (obrigatória); `onUpdate` = `Cascade` nos dois casos.
- Não há suporte em many-to-many implícito: use tabela de junção explícita.
- PostgreSQL: `NoAction` pode adiar a checagem para o fim da transação. `SetNull` em campo não-nulo é aceito pelo schema mas falha em runtime (o Prisma avisa).

## Índices (v7)
- `@@index([campos])`; `@unique`/`@@unique` criam constraint única; `@id`/`@@id` chave primária.
- Opções: `map` (nome no banco, todos), `sort` (Asc/Desc), `type` só em `@@index` e só PostgreSQL (`Hash`, `Gin`, `Gist`, `SpGist`, `Brin`; padrão `BTree`), `length` e `clustered` (MySQL e SQL Server, não PostgreSQL).
- Nome padrão de índice sem `map`: `Post_title_idx` (dito pela página). Os padrões `User_email_key` e `Example_pkey` aparecem só em exemplos.
- Índices com função (ex. `to_tsvector`) ainda não são suportados e não aparecem no `db pull`.
- Índice parcial (`where`) exige o preview feature `partialIndexes`.
- Datasource v7: `provider`, `relationMode`, `schemas`, `extensions`; as URLs saem do schema (ver v7-config.md).

Não verificado: a sintaxe `where: { a_b: {...} }` de unique composto no client (página de models não mostra); `@@unique` com `map`/`name` (a referência lida não traz a seção); `relationMode = "prisma"` além do que a página de referential actions diz.
