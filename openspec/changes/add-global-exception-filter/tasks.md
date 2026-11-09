# Tasks

Executor: `backend`. O e2e com banco (itens 1.1, 3.1 e 5.2) está PENDENTE e fica para CI/QA: não há Postgres local e `test/global-exception-filter.e2e-spec.ts` NÃO existe. Rodar os comandos a partir de `packages/backend` (ou com `--cwd packages/backend` pela raiz),
conforme `packages/backend/CLAUDE.md`. `yarn test` roda specs unitários (`*.spec.ts`), `yarn test:e2e` roda
`test/*.e2e-spec.ts`. Nunca `yarn lint` (reescreve arquivos) — usar `yarn lint:check`.

> **Nota de execução (desvios da spec original):** não há Postgres nem Redis neste ambiente de desenvolvimento, e
> o `test/*.e2e-spec.ts` existente sobe o `AppModule` real sem banco. Em vez de um e2e com banco (grupos 1 e 3),
> os testes das 6 rotas de #86 ficaram em `packages/backend/src/modules/shared/filters/global-exception.filter.routes.spec.ts`:
> controllers e services REAIS, com `PrismaService` dobrado lançando o mesmo `PrismaClientKnownRequestError` do Prisma.
> Antes do filtro as 6 rotas respondiam 500 (evidência na PR); com o filtro respondem 404/400/409. O corpo mantém o
> formato dos erros de domínio do Nest (`statusCode`, `message` e o rótulo `error`); só o 500 é `{ statusCode, message }`.
> Mensagem do 500: "Erro interno do servidor".

## 1. Testes que hoje falham (provam os 500 das 6 rotas do #86)

- [ ] 1.1 PENDENTE (CI/QA, precisa de Postgres): criar `packages/backend/test/global-exception-filter.e2e-spec.ts`
      reproduzindo as 6 rotas do #86 contra o `AppModule` real (padrão de `test/app.e2e-spec.ts`): `PUT
    /products/:id` (id inexistente), `POST /products` e `PUT /products/:id` (`categoryId` inexistente), `PUT
    /categories/:id` (nome duplicado), `POST /affiliate-links` (`productId` inexistente), `PATCH
    /status/incidents/:id/resolve` (id inexistente) e duas chamadas concorrentes de `POST /feedback/:id/like`.
      **O que foi feito de fato:** as 6 rotas estão cobertas por `global-exception.filter.routes.spec.ts`
      (controllers e services reais, `PrismaService` dobrado lançando `PrismaClientKnownRequestError`), sem banco
- [x] 1.2 Registrar no corpo do commit/PR (não neste arquivo) que os testes de 1.1 falham no estado atual, para servir
      de evidência de regressão antes do fix. Verificar com `git diff --stat` mostrando só o arquivo de teste novo
      nesta etapa (nenhum arquivo de produção alterado ainda)

## 2. Implementar o filtro global

- [x] 2.1 Criar `packages/backend/src/modules/shared/filters/global-exception.filter.ts` com a classe
      `GlobalExceptionFilter implements ExceptionFilter`, decorada `@Catch()` (captura tudo). Lógica: `HttpException`
      → repassar `getStatus()`/`getResponse()` sem alteração; erro de biblioteca só é repassado com `expose === true` (body-parser/http-errors), qualquer outro (ex.: Stripe 401/429) → 500 genérico; `Prisma.PrismaClientKnownRequestError` (importar
      `Prisma` do client gerado, mesmo caminho usado em outros módulos, ex. `../../../generated/prisma/client`) com
      `code === 'P2002'` → 409, `code === 'P2003'` → 400, `code === 'P2025'` → 404, cada um com mensagem fixa em
      português e sem nome de tabela/constraint/coluna; qualquer outro erro (incluindo Prisma com outro código) → 500
      com mensagem genérica fixa. Resposta sempre no formato `{ statusCode, message }`. Verificar com
      `yarn --cwd packages/backend type-check`
- [x] 2.2 No mesmo filtro, logar via `Logger` (ou o logger já usado no projeto) o id de requisição (header
      `x-request-id` do `Request` se presente, senão `randomUUID()`), método, rota, status resultante e, para os
      ramos não-`HttpException`, a mensagem/stack (e código Prisma quando aplicável) — nunca o header `Authorization`,
      cookies, corpo bruto da requisição, senha ou token. Verificar com leitura do diff confirmando que nenhum
      `request.headers`, `request.body` ou `request.cookies` completo é logado (só campos específicos e seguros)
- [x] 2.3 Registrar o filtro em `packages/backend/src/app.module.ts`: adicionar
      `{ provide: APP_FILTER, useClass: GlobalExceptionFilter }` ao array `providers`, ao lado dos `APP_GUARD`
      existentes, importando `APP_FILTER` de `@nestjs/core`. Verificar com
      `grep -n "APP_FILTER" packages/backend/src/app.module.ts` mostrando a linha nova

## 3. Testes que provam o fix

- [ ] 3.1 PENDENTE (CI/QA, precisa de Postgres): rodar o e2e de 1.1 e confirmar 404/400/409 nas 6 rotas, com corpo sem
      nome de tabela, constraint, coluna ou texto do Prisma. **O que foi feito de fato:** os mesmos status e a
      ausência de vazamento do Prisma são verificados em `global-exception.filter.routes.spec.ts` (Prisma
      dobrado); a corrida real do `like` concorrente só é provada com banco
- [x] 3.2 Criar `packages/backend/src/modules/shared/filters/global-exception.filter.spec.ts` (unit test, instanciando
      o filtro com um `ArgumentsHost` mockado) cobrindo: `HttpException` preservada (status e corpo idênticos ao
      lançado); `P2002`→409, `P2003`→400, `P2025`→404 com corpo `{statusCode, message}` fixo; erro desconhecido (ex.
      `new Error('boom')`, ou `PrismaClientKnownRequestError` com outro código) → 500 genérico, sem a mensagem
      original no corpo da resposta; chamada ao logger inclui um id de requisição e não inclui um valor sintético de
      `Authorization`/token/senha passado no mock do request. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=global-exception.filter`
- [x] 3.3 Teste de regressão (feito em `global-exception.filter.routes.spec.ts`: 404 de categoria e 400 do ValidationPipe com o mesmo status/corpo com e sem filtro; o e2e completo com banco fica para o CI) para as rotas que já respondem `HttpException` de domínio hoje (ex.: `GET
    /products/:id` inexistente via `findOne`/`findApprovedSummary`, `GET /categories/:id` inexistente, erros 401/
      403 de auth) continuam com o mesmo status e a mesma mensagem de antes do filtro (nenhuma regressão). Verificar
      com `yarn --cwd packages/backend test:e2e` completo sem nenhum teste pré-existente quebrado

## 4. Preservar os try/catch de negócio existentes (não tocar)

- [x] 4.1 Confirmar que `campaigns.service.ts` (linhas 35-42 e 282, retomada idempotente de `SalesPost` por `jobId`
      duplicado) e `status-subscription.service.ts` (linhas 56-60, anti-enumeração no reenvio de confirmação de
      e-mail) continuam exatamente como estavam — nenhuma linha alterada por esta change — e rodar os testes
      existentes desses dois módulos para confirmar que o comportamento de negócio (retomada e anti-enumeração)
      continua intacto com o filtro global registrado. Verificar com
      `yarn --cwd packages/backend test --testPathPattern="campaigns|status-subscription"` todo verde e
      `git diff --stat packages/backend/src/modules/campaigns/campaigns.service.ts packages/backend/src/modules/health/status-subscription.service.ts`
      vazio

## 5. Qualidade

- [x] 5.1 Rodar lint e type-check completos do backend. Verificar com `yarn --cwd packages/backend lint:check` e
      `yarn --cwd packages/backend type-check` sem erro novo
- [ ] 5.2 PENDENTE (CI/QA): rodar a suíte completa (unit + e2e) antes do merge. **O que foi feito de fato:** apenas
      `yarn test` (unit) verde; `yarn test:e2e` NÃO foi rodado (sem Postgres/Redis locais) e não há e2e novo desta
      change. Verificar com `yarn --cwd packages/backend test && yarn --cwd packages/backend test:e2e` todo verde

## Workflow follow-up

`qa` confirma as 6 rotas do #86 manualmente (ou via os e2e desta change) depois do merge e abre `[qa]` se algum corpo
de resposta ainda vazar detalhe do Prisma. `devops`/quem revisar a PR lista os dois try/catch preservados
(`campaigns.service.ts`, `status-subscription.service.ts`) na descrição da PR, conforme pedido pela #224. Arquivar
esta change só depois da revisão (`openspec archive`), não antes.
