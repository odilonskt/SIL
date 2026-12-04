# Client: CRUD, filtros, select/include, undefined, raw SQL (v7)

Fontes (todas v7):
- https://www.prisma.io/docs/orm/v7/prisma-client/queries/crud
- https://www.prisma.io/docs/orm/v7/prisma-client/queries/filtering-and-sorting
- https://www.prisma.io/docs/orm/v7/prisma-client/queries/select-fields
- https://www.prisma.io/docs/orm/v7/prisma-client/special-fields-and-types/null-and-undefined
- https://www.prisma.io/docs/orm/v7/prisma-client/using-raw-sql/raw-queries
- https://www.prisma.io/docs/orm/v7/reference/prisma-client-reference (lida só até o caractere 100000 de 186226)

## CRUD
- `findUnique`: `where` exige campo único (inclui `@@unique`/`@@id`); devolve `null` se não achar. `findUniqueOrThrow`/`findFirstOrThrow` lançam `PrismaClientKnownRequestError`; dentro de `$transaction([...])` o erro não desfaz as outras operações (use transação interativa).
- `update` e `delete` lançam `P2025` se o registro não existe; `updateMany`/`deleteMany` não lançam, devolvem `{ count }`.
- `createMany` devolve `{ count }`; `skipDuplicates` não existe em MongoDB, SQL Server e SQLite. `createManyAndReturn` e `updateManyAndReturn`: PostgreSQL, CockroachDB, SQLite.
- `delete`/`deleteMany` falham se houver relação obrigatória apontando para o registro; a página sugere relação opcional, reatribuir os filhos, ou apagar filhos e pai em um `$transaction`; `deleteMany({})` apaga tudo.
- Operações atômicas: `{ views: { increment: 1 } }`.
- `upsert` usa `INSERT ... ON CONFLICT` nativo só se todas valem: banco CockroachDB/PostgreSQL/SQLite; sem queries aninhadas em `create`/`update`; sem leitura aninhada na seleção; um só model; `where` com exatamente um campo único; valor desse campo igual em `where` e `create`. Fora disso o Prisma Client faz o upsert e upserts concorrentes podem dar `P2002`, que a aplicação pode capturar e repetir.

## Filtros e ordenação
- `where` com `OR`/`AND`/`NOT`; relação com `some` (a página só mostra `some`); `orderBy`; `_relevance` em PostgreSQL/MySQL; ordem de nulos suportada em alguns bancos.
- Case-insensitive depende do banco/collation; a página manda ver a referência da API para `mode`.

## select, include, omit
- Sem opção: todos os campos escalares, sem relações. `select` devolve só os listados; `include` acrescenta relações; `select` dentro de relação escolhe campos do relacionado.
- A página diz que se pode combinar os dois padrões, mas não mostra `select` e `include` no mesmo nível. `omit` só é apontado para outra página.

## undefined e null (v7)
- `null` é valor: `where: { name: null }` filtra vazios. `undefined` significa "não fazer nada": a chave é ignorada.
- `findMany({ where: { name: undefined } })` devolve todas as linhas; `findFirst` com `undefined` devolve a primeira; `null` não é filtro válido em `findUnique`.
- A página trata `deleteMany({ where: { id: undefined } })` como apagando todos os usuários, e o mesmo raciocínio vale para `updateMany` e operações em vários registros. Em `OR`, undefined dá lista vazia; em `AND`/`NOT`, todos os itens.
- Preview `strictUndefinedChecks` (em `previewFeatures` do generator): `undefined` explícito lança erro; use `Prisma.skip` para omitir (`email: optionalEmail ?? Prisma.skip`). A página recomenda ativar e também o `exactOptionalPropertyTypes` do TypeScript.
- Em resolvers GraphQL, converter `null` de entrada em `undefined` deixa o campo inalterado.

## Raw SQL
- `$queryRaw` (linhas), `$executeRaw` (contagem de afetadas); `$queryRawUnsafe`/`$executeRawUnsafe` aumentam muito o risco de SQL injection. Uma query por chamada; vários statements na mesma string não são suportados.
- Template tag escapa as variáveis: `` prisma.$queryRaw`SELECT * FROM User WHERE email = ${email}` ``. Também aceita `Prisma.sql`; `Prisma.join(ids)` para `IN`; `Prisma.sql`/`Prisma.empty` para trechos condicionais; `Prisma.raw` insere sem escape (inseguro com entrada de usuário).
- Variáveis só valem para valores: não para nome de tabela, coluna, banco ou palavra-chave, nem dentro de string literal (use `'texto ' || ${x}`). Tabela dinâmica no PostgreSQL exige `$queryRawUnsafe` (com `$1`, `$2`; MySQL usa `?`).
- Inseguro: montar o array do template à mão, `Prisma.raw` com entrada do usuário, concatenar entrada em `$queryRawUnsafe`.
- Retorno: sem tipo é `unknown` (`$queryRaw<User[]>` tipa); inteiros 64 bits e unsigned 32 viram `BigInt`, numeric vira `Decimal`, bytes `Uint8Array`, datas `Date`. Sem cast implícito: `LENGTH(${42}::text)`; inteiros JS vão como `INT8`.
- Funcionam dentro de transações. A página recomenda TypedSQL para SQL tipado.

Não verificado: `mode: insensitive`, `equals`, `not`, `in`, `contains`, `every`, `none`, `is`/`isNot` (a página de filtros não os descreve); sintaxe de `omit`; relation load strategy; limite de parâmetros em raw; resto da referência da API (caracteres 100000 em diante).
