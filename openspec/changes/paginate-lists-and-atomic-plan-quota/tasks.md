Issues: #62, #63. Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz); do WSL use
`cmd.exe /c "cd /d <caminho> && yarn ..."`. Em cada grupo a ordem é: spec que reproduz a falha e **falha**, depois a
correção. #63 é código de pagamento: o grupo 3 exige um teste de concorrência real contra Postgres (não um teste
sequencial disfarçado) — ver `design.md` D5. A migration do grupo 4 é escrita manualmente (sem Postgres neste
sandbox, ver `design.md` D4) e revisada pelo agente `migrations` antes de aplicar num ambiente com banco de verdade.

## 1. Paginação: sales-posts (backend)

- [ ] 1.1 Em `sales-posts.service.spec.ts` e/ou um spec de controller, cenário: `findAll` com `page: 2` devolve a
  segunda página e `{ items, meta }`. Verificar com `yarn --cwd packages/backend test --testPathPattern=sales-posts
  .service` e confirmar que **falha** (hoje não há `page`/`skip` nem envelope `meta`)
- [ ] 1.2 Em `dto/list-sales-posts-query.dto.ts`, acrescentar `page` (`@IsOptional() @Type(() => Number) @IsInt()
  @Min(1)`). Em `sales-posts.service.ts`, `findAll`: calcular `skip` a partir de `page`, rodar `findMany` e `count`
  em paralelo, devolver `{ items, meta: { total, page, limit, totalPages } }`. Atualizar
  `sales-posts.controller.ts` para repassar `query.page`. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=sales-posts.service && yarn --cwd packages/backend type-check`

## 2. Paginação: campaigns, affiliate-links, support (backend)

- [ ] 2.1 Specs de cada service (`campaigns.service.spec.ts`, `affiliate-links.service.spec.ts`, `support.service
  .spec.ts`): `findAll` com `page`/`limit` devolve `{ items, meta }` paginado; `limit` acima do teto configurado
  devolve erro de validação no DTO correspondente (spec de DTO: `validate()` do `class-validator`). Verificar com
  `yarn --cwd packages/backend test --testPathPattern="campaigns.service|affiliate-links.service|support.service"`
  e confirmar que **falham**
- [ ] 2.2 Criar `dto/list-campaigns-query.dto.ts`, `dto/list-affiliate-links-query.dto.ts`,
  `dto/list-support-tickets-query.dto.ts` (mesmo padrão de `activity/dto/get-activity-query.dto.ts`: `page`/`limit`
  com `@IsInt`/`@Min`/`@Max`). Em `campaigns.service.ts`, `affiliate-links.service.ts` e `support.service.ts`,
  `findAll`: aceitar `page`/`limit`, rodar `findMany`+`count` em paralelo, devolver `{ items, meta }`. Atualizar os
  três controllers para receber `@Query() query: List*QueryDto` e repassar. Verificar com
  `yarn --cwd packages/backend test --testPathPattern="campaigns.service|affiliate-links.service|support.service|
  campaigns.controller|affiliate-links.controller|support.controller" && yarn --cwd packages/backend type-check`

## 3. Quota atômica (backend)

- [ ] 3.1 Specs unitárias em `plan-access.service.spec.ts`: `withUserQuotaLock` abre a transação e trava a linha do
  usuário antes de rodar `fn` (mock de `$transaction`/`$queryRaw` confere a ordem das chamadas);
  `assertCanPublish`/`assertCanGenerateAffiliateLink` aceitam um `tx` opcional e usam `this.prisma` quando omitido.
  Verificar com `yarn --cwd packages/backend test --testPathPattern=plan-access` e confirmar que **falham** (o
  método ainda não existe)
- [ ] 3.2 Em `plan-access.service.ts`: implementar `withUserQuotaLock<T>(userId, fn: (tx) => Promise<T>): Promise<T>`
  (`$transaction` + `SELECT id FROM "User" WHERE id = $1 FOR UPDATE` via `tx.$queryRaw`); dar a
  `assertCanPublish`/`assertCanGenerateAffiliateLink` uma assinatura que aceita `tx` opcional, e trocar o `WHERE` de
  `assertCanPublish` para `status: { in: ['SCHEDULED', 'SENT'] }` (D2 de `design.md` — se
  `reconcile-campaign-scheduler-and-connection-cascade` já tiver aplicado essa troca, só confirmar, não duplicar).
  Em `sales-posts.service.ts` (`create`) e `affiliate-links.service.ts` (`create`), envolver checagem + criação em
  `withUserQuotaLock`. Em `campaigns.service.ts` (`runOnce`), envolver a checagem de `assertCanPublish` (dentro de
  `assertRunnable`) e a criação do `SalesPost` no mesmo lock — cuidado: `assertRunnable` também checa
  `assertUserActive`/`hasAutomationAccess`/canal/produto aprovado, que não precisam estar dentro do lock (só a conta
  + criação da publicação). Verificar com `yarn --cwd packages/backend test --testPathPattern="plan-access|sales-
  posts.service|affiliate-links.service|campaigns.service" && yarn --cwd packages/backend type-check`
- [ ] 3.3 Escrever um teste e2e (`test/plan-quota-concurrency.e2e-spec.ts`) contra Postgres real: seed de um usuário
  com plano de limite `L` e `L - 1` publicações já existentes no mês; disparar `N` (`N ≥ 2`, sugestão 5) chamadas
  `Promise.all` de `POST /automation/posts`; afirmar exatamente 1 `201` e `N - 1` respostas de limite atingido (não
  500, não timeout). Repetir o mesmo teste para `POST /affiliate-links`. Verificar com
  `yarn --cwd packages/backend test:e2e --testPathPattern=plan-quota-concurrency` contra um Postgres local
  (`docs/DEVELOPMENT.md`), **antes** da correção do grupo 3.2, confirmando que mais de 1 chamada sucede; depois da
  correção, confirmando exatamente 1

## 4. Índice composto em SalesPost (backend)

- [ ] 4.1 Em `prisma/schema.prisma`, `model SalesPost`: trocar `@@index([userId])` por
  `@@index([userId, createdAt])`. Criar manualmente
  `prisma/migrations/<timestamp posterior à última migration presente>_sales_post_user_created_at_index/
  migration.sql` com o SQL exato de `design.md` D4 (`DROP INDEX` do índice antigo + `CREATE INDEX` do composto).
  Revisar com o agente `migrations`. Verificar com `yarn --cwd packages/backend prisma:generate &&
  yarn --cwd packages/backend prisma validate && yarn --cwd packages/backend prisma format &&
  yarn --cwd packages/backend prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel
  prisma/schema.prisma --script` sem diff

## 5. Fechamento (backend)

- [ ] 5.1 Suíte inteira, tipos e lint sem `--fix`. Verificar com
  `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check &&
  yarn --cwd packages/backend lint:check`
- [ ] 5.2 Conferir que a única migration desta change é a do índice. Verificar com
  `git diff --stat -- packages/backend/prisma`
- [ ] 5.3 Rodar o e2e de concorrência do grupo 3.3 contra Postgres real num ambiente com dados de verdade (não
  mockado) e anexar o resultado ao PR (contagem de sucessos/falhas, sem dado pessoal). Verificar com
  `yarn --cwd packages/backend test:e2e --testPathPattern=plan-quota-concurrency` com saída anexada

## Workflow follow-up

`qa` repete o e2e de concorrência do grupo 3.3 com `N` maior (ex.: 20) e confere o `{ items, meta }` das quatro
listas num cliente HTTP real; `devops` revisa a migration do grupo 4 antes do deploy (índice novo num ambiente com
muitas linhas pode levar tempo para construir — considerar `CREATE INDEX CONCURRENTLY` se a tabela já for grande em
produção); reconciliar com `reconcile-campaign-scheduler-and-connection-cascade` no `WHERE` de `assertCanPublish`
antes de arquivar; arquivar só depois da revisão (`openspec archive`, não pelo `spec-writer`).
