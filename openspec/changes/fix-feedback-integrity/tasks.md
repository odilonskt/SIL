# Tasks

Regra: em cada grupo de correção, primeiro o teste que reproduz a falha (e **falha** pelo motivo certo), depois a
correção, depois a revisão com a skill `security-review`. Specs `*.spec.ts` ao lado do código, `PrismaService`
simulado. Node roda no Windows (ver `CLAUDE.md`). Migrations só com `prisma migrate deploy`; nunca `migrate reset`.
Todos os grupos são do agente `backend`, exceto o 4 (verificação de dados, com `devops` quando for banco real).

## 1. Testes que reproduzem a falha

- [ ] 1.1 Em `feedback/feedback.service.spec.ts`: (a) `create` com o `feedback.create` do Prisma rejeitando com `P2002` lança `ForbiddenException('Você já deu feedback para este produto')`; (b) duas chamadas concorrentes com `Promise.allSettled`, a segunda rejeitando com `P2002`, dão uma review e um `ForbiddenException`; (c) erro que não é `P2002` é propagado sem virar `ForbiddenException`; (d) `create` para produto `PENDING`, `REJECTED` e `ARCHIVED` lança `NotFoundException` sem chamar `feedback.create`; (e) `update` chamado com objeto contendo `productId` e `userId` chama `feedback.update` com `data` só de `rating` e `comment`. Atualizar o teste existente "impede um segundo feedback do mesmo usuário pro mesmo produto" para simular `P2002` em vez de `findFirst`. Verificar com `yarn --cwd packages/backend test feedback.service` (os casos (a), (b), (d) e (e) falham hoje: produto pendente é aceito e `productId` é gravado)
- [ ] 1.2 Em `feedback/feedback.controller.spec.ts` (ou um spec HTTP com `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })`): `PATCH /feedback/:id` com `{ "productId": "<uuid>" }` dá 400 e o serviço não é chamado; `{ "userId": "x" }` dá 400; `{ "rating": 4, "comment": "ok" }` dá 200. Verificar com `yarn --cwd packages/backend test feedback.controller` (o caso de `productId` falha hoje: responde 200)

## 2. Correção no serviço e no DTO

- [ ] 2.1 Mover `isUniqueConstraintViolation` de `campaigns/campaigns.service.ts` para `shared/prisma/is-unique-violation.ts` (com spec curto: `P2002` verdadeiro; outro código, `null` e valor não objeto, falso) e importar nos dois serviços. Verificar com `yarn --cwd packages/backend test is-unique-violation campaigns.service` e `grep -rn "P2002" packages/backend/src --include=*.ts` mostrando só o helper e os specs
- [ ] 2.2 `feedback/dto/update-feedback.dto.ts`: `PartialType(PickType(CreateFeedbackDto, ['rating', 'comment'] as const))`. Verificar com `yarn --cwd packages/backend test feedback.controller`
- [ ] 2.3 `feedback.service.ts`: em `create`, buscar o produto com `select: { id: true, status: true }`, lançar `NotFoundException` se não existir ou não for `APPROVED`, remover o `findFirst` e capturar `P2002` do `feedback.create` como `ForbiddenException` (mesma mensagem); em `update`, `data: { rating: dto.rating, comment: dto.comment }` (sem campos `undefined` que o Prisma ignore de forma diferente: usar spread condicional se preciso). Verificar com `yarn --cwd packages/backend test feedback && yarn --cwd packages/backend type-check` (todos os testes do grupo 1 passam)
- [ ] 2.4 Revisão de segurança do grupo 2 (bypass da regra de uma review por produto, mass assignment em `update`, enumeração de produto pendente). Verificar com a skill `security-review` (sem achado aberto)

## 3. Schema e migration

- [ ] 3.1 Em `prisma/schema.prisma`, `model Feedback`: acrescentar `@@unique([userId, productId])`. Criar a migration `prisma/migrations/<timestamp posterior à última migration presente>_feedback_unique_user_product/migration.sql` com o `DELETE` de duplicatas e o `CREATE UNIQUE INDEX "Feedback_userId_productId_key"` exatamente como em `design.md`. Verificar com `yarn --cwd packages/backend prisma:generate` e `yarn --cwd packages/backend type-check`
- [ ] 3.2 Teste da migration em banco descartável (nunca no banco de desenvolvimento com dados que importam): inserir por SQL 3 reviews do mesmo par e 2 pares únicos, aplicar a migration e conferir. Verificar com `psql` contando `select count(*) from "Feedback"` (esperado: 3, uma do par duplicado mais as duas únicas, a sobrevivente sendo a de menor `createdAt`) e `\d "Feedback"` mostrando o índice `Feedback_userId_productId_key`
- [ ] 3.3 Confirmar a restrição no banco: tentar inserir uma segunda linha do mesmo par. Verificar com a saída do `psql` contendo `duplicate key value violates unique constraint "Feedback_userId_productId_key"`

## 4. Dados existentes antes do deploy (agente `devops`, em cada ambiente com dados)

- [ ] 4.1 Rodar a verificação prévia (consulta do `design.md`) no banco do ambiente e registrar o resultado na PR (zero ou lista de pares). Verificar com a saída da consulta anexada à PR
- [ ] 4.2 Se maior que zero, fazer backup antes: `pg_dump -t '"Feedback"' -t '"FeedbackLike"' <conexão> > feedback-backup.sql` (arquivo fora do repositório, sem versionar) e só então `prisma migrate deploy`. Verificar com `ls` do arquivo de backup e `yarn --cwd packages/backend prisma migrate status` sem migrations pendentes depois

## 5. Fechamento

- [ ] 5.1 Suíte completa, type-check e lint sem reescrever arquivos. Verificar com `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check`
- [ ] 5.2 Revisão de segurança final do diff completo (inclui o SQL da migration). Verificar com a skill `security-review` (sem achado aberto)

## Workflow follow-up

`qa` valida pela API com dois usuários e três produtos (um `PENDING`): `POST /feedback` duplicado dá 403; dois `POST` em paralelo (`curl ... & curl ...`) gravam uma review; `PATCH /feedback/:id` com `productId` dá 400 e a review não muda de produto; `POST /feedback` para o produto `PENDING` dá 404. Análise do `devops`: migration destrutiva condicionada à verificação e ao backup do grupo 4; nenhuma env nova. Ordem em relação a `fix-cross-user-data-exposure`: qualquer uma primeiro, rebaseando o `include` de `create`/`update`. Arquivar a change só após a revisão (`openspec archive`).
