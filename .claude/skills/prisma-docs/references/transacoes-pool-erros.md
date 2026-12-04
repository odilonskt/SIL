# Transações, pool de conexões, códigos de erro (v7)

Fontes (todas v7):
- https://www.prisma.io/docs/orm/v7/prisma-client/queries/transactions
- https://www.prisma.io/docs/orm/v7/prisma-client/setup-and-configuration/databases-connections/connection-pool
- https://www.prisma.io/docs/orm/v7/reference/error-reference

## Transações
- Dependentes: nested writes (`create` com `posts: { create: [...] }`); falhou uma, desfaz tudo.
- Independentes: `$transaction([a, b])` roda em ordem numa transação, mas não passa IDs gerados entre operações. IDs pré-calculados (UUID) permitem usar o array no lugar de dependência.
- Operações em lote (`createMany`, `updateMany`, `deleteMany`, e as `...AndReturn`) são transações; `updateMany` e `deleteMany` não aceitam nested writes.
- Interativa: `$transaction(async (tx) => { ... })`; lançar erro desfaz, retornar confirma. Opções: `maxWait` (padrão 2000 ms), `timeout` (padrão 5000 ms), `isolationLevel` (padrão do banco).
- Isolamento: `ReadUncommitted`, `ReadCommitted`, `RepeatableRead`, `Snapshot` (só SQL Server), `Serializable`; não existe em MongoDB. Padrão do PostgreSQL: `ReadCommitted`.
- Conflitos/deadlocks em níveis baixos: a página recomenda `Serializable` e repetir ao receber `P2034`.
- `Promise.all` dentro da transação roda em série (uma transação usa uma conexão, que executa uma query por vez).
- Aviso literal: mantenha transações curtas; evite chamadas de rede e queries lentas dentro da interativa.
- Ler-modificar-escrever: transação interativa, lógica idempotente ou controle otimista (campo `version`, `updateMany` com `id` e `version` no `where`, falhar se `count` for 0).

## Pool com driver adapter (PostgreSQL, adapter `pg`)
- O pool é do driver Node.js, com os padrões dele; é criado no primeiro `$connect()` ou na primeira query.
- Campos v7 (padrão): `max` (10), `connectionTimeoutMillis` (0, sem timeout), `idleTimeoutMillis` (10 s), `maxLifetimeSeconds` (0).
- v6 usava `connect_timeout` de 5 s e `max_idle_connection_lifetime` de 300 s; para igualar: `connectionTimeoutMillis: 5_000`, `idleTimeoutMillis: 300_000` no `new PrismaPg({...})`.
- Serverless: cada instância tem seu `PrismaClient` e pool e pode esgotar o limite do banco; a página recomenda pooler externo (PgBouncer). Em modo transação não conte com estado de sessão (`SET`).
- A página não recomenda explicitamente uma única instância de `PrismaClient` e não dá fórmula de tamanho do pool.

## Erros
- Erros do query engine: `PrismaClientKnownRequestError` com `code`, `meta` (ex. `{ target: ['email'] }`), `message`, `clientVersion`. Falhas de conexão/início (P1000, P1001): `PrismaClientInitializationError` com `errorCode`.
- P2002 violação de unique (`meta.target`); P2003 violação de foreign key; P2011 violação de null; P2012 valor obrigatório ausente; P2014 mudança violaria relação obrigatória; P2018 registros conectados obrigatórios não achados.
- P2025 "dependia de registros obrigatórios não encontrados" (update/delete sem registro).
- P2021 tabela não existe; P2022 coluna não existe.
- P2024 timeout ao pegar conexão do pool (na v7, tamanho e timeout ficam no adapter); P2028 erro da API de transação; P2034 conflito de escrita ou deadlock (repetir).
- P1000 autenticação falhou; P1001 servidor inalcançável; P1002 timeout; P1008 operação expirou; P1010 acesso negado ao usuário (na v7 pode ser SSL do `node-pg`); P1013 connection string inválida; P1017 servidor fechou a conexão.
- Códigos P3xxx do Migrate: ver migrate.md.

Não verificado: tamanho ideal do pool; se `P2028` aparece quando estoura o `timeout` da interativa (a página só dá a mensagem genérica); códigos fora da lista acima.
