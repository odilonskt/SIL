---
name: prisma-docs
description: Reúne fatos da documentação oficial do Prisma ORM v7 (PostgreSQL) sobre schema.prisma, migrations, queries, transações, SQL cru, códigos de erro P20xx/P30xx, prisma.config.ts, generator e driver adapter. Usar ao alterar schema.prisma, criar ou aplicar migration (migrate dev vs deploy), usar transação ou raw query, tratar erro P20xx, rodar prisma generate ou subir de versão. Segurança e ownership ficam em nestjs-seguranca-solid.
---

# prisma-docs (Prisma ORM v7, só da doc oficial)

Base das URLs: `P` = https://www.prisma.io/docs/orm . A URL sem `/v7/` pode servir a v8; prefira `P/v7/...`.
Leia só a referência da tarefa. Cada arquivo traz URL da fonte e uma linha "Não verificado".

| Tarefa | Referência |
|---|---|
| Subir para v7, prisma.config.ts, .env, generator, adapter | references/v7-config.md |
| Models, enums, relações, onDelete, @unique/@@unique, índices | references/schema.md |
| migrate dev/deploy/resolve/status, shadow DB, baseline, migration editada | references/migrate.md |
| CRUD, upsert, filtros, select/include, undefined, $queryRaw | references/queries.md |
| $transaction, isolamento, pool, códigos P1xxx/P2xxx | references/transacoes-pool-erros.md |

## 10 armadilhas

1. v7 não carrega `.env`; `import "dotenv/config"` no config, e `env()` lança se a variável falta. `P/reference/prisma-config-reference`
2. `url`, `directUrl` e `shadowDatabaseUrl` saíram do schema para `datasource` do `prisma.config.ts`. `P/more/upgrade-guides/upgrading-versions/upgrading-to-prisma-7`
3. Generator `prisma-client` exige `output`; `migrate dev` e `db push` não rodam `generate` nem seed. `P/v7/reference/prisma-cli-reference`
4. Adapter é obrigatório (`PrismaPg`); `pg` tem `connectionTimeoutMillis` 0 (v6: 5 s) e `max` 10. `P/v7/prisma-client/setup-and-configuration/databases-connections/connection-pool`
5. `migrate dev` nunca em produção; `migrate deploy` no CI não usa shadow nem detecta drift. `P/prisma-migrate/workflows/development-and-production`
6. Migration aplicada editada quebra `dev` e `deploy` avisa; para renomear campo use `--create-only` e edite (senão vira drop e recria). `P/v7/prisma-migrate/understanding-prisma-migrate/migration-histories`
7. `undefined` no `where` é ignorado: `deleteMany({ where: { id: undefined } })` apaga tudo; preview `strictUndefinedChecks` e `Prisma.skip`. `P/v7/prisma-client/special-fields-and-types/null-and-undefined`
8. Transação interativa: `maxWait` 2 s, `timeout` 5 s; sem rede dentro; repetir em `P2034`; `Promise.all` dentro dela roda em série. `P/v7/prisma-client/queries/transactions`
9. `$queryRaw` com template tag escapa; `Unsafe` e `Prisma.raw` não, e variável não vale para nome de tabela ou coluna. `P/v7/prisma-client/using-raw-sql/raw-queries`
10. `update`/`delete` lançam `P2025`, `updateMany`/`deleteMany` devolvem `count`, `findUnique` devolve `null`; upsert fora do caso nativo pode dar `P2002`. `P/v7/reference/prisma-client-reference`

## No SIL (conferido em `packages/backend`, 2026-11-30)
- Já está no padrão v7: generator `prisma-client` com `output = "../generated/prisma"`, `prisma.config.ts`, adaptador `PrismaPg` em `shared/prisma/prisma.service.ts` (o único client).
- O pool define `connectionTimeoutMillis` (5 s por padrão, `DATABASE_POOL_*` em `pool-config.ts`): a armadilha 4 não vale aqui.
- 25 enums, nenhum com `@map`: o conflito da doc sobre enum com `@map` não se aplica. 72 migrations: nunca edite uma já criada (o guard bloqueia); corrija com migration nova.
- Prisma -> HTTP só no `GlobalExceptionFilter` (`P2002` 409, `P2003` 400, `P2025` 404); o service não precisa de `try/catch`.

Conflito aberto entre páginas (enum com `@map` no TypeScript gerado): ver references/schema.md.
