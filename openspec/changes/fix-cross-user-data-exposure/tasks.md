# Tasks

Regra: em cada grupo de correção, primeiro o teste que reproduz a falha (e **falha** pelo motivo certo), depois a
correção, depois a revisão com a skill `security-review`. Specs `*.spec.ts` ao lado do código, `PrismaService`
simulado. Node roda no Windows (ver `CLAUDE.md`). Todos os grupos são do agente `backend`, exceto o 5 (`frontend`).
Não tocar em `modules/social-connections` nem em `modules/automation/social-connections`.

## 1. Campanhas (agente `backend`)

- [x] 1.1 Testes vermelhos em `campaigns/campaigns.service.spec.ts`: com campanha cujo produto tem um link de A e um de B, `findOne(A)` devolve só o de A, só com `id`, `marketplace`, `generatedUrl`; sem link próprio, `affiliateLinks` é `[]`; `JSON.stringify` das respostas de `create`, `findAll`, `findOne` e `update` não contém `"credential"` nem `"suggestedByUserId"`; a consulta do Prisma usa `select` na conexão e `where: { userId }` em `affiliateLinks`. Caso de `runOnce`: o publisher recebe a credencial decifrada de uma consulta `socialConnection.findFirst({ where: { id, userId } })`, e conexão não encontrada lança 404 sem publicar. Verificar com `yarn --cwd packages/backend test campaigns.service` (os casos de vazamento falham, `runOnce` com a nova consulta falha)
- [x] 1.2 Corrigir `campaigns.service.ts`: trocar `CAMPAIGN_DETAIL_INCLUDE` por uma função `campaignDetailInclude(userId)` com `connection: { select: { id, platform, label, isActive } }` e `products: { select: { productId, product: { select: { id, name, description, price, originalPrice, imageUrl, status, categoryId, affiliateLinks: { where: { userId }, select: { id, marketplace, generatedUrl } } } } } }`, passar `userId` em `create`, `findAll`, `update` e `getOwnedWithDetails`, e fazer `runOnce` ler `platform` e `credential` pela consulta própria antes de `publisher.publish`. Verificar com `yarn --cwd packages/backend test campaigns && yarn --cwd packages/backend type-check`
- [ ] 1.3 Revisão de segurança do grupo 1. Verificar com a skill `security-review` (sem achado aberto)

## 2. Produtos públicos e API por chave (agente `backend`)

- [x] 2.1 Testes vermelhos: em `public-products.controller.spec.ts`, `random` com a chave de A devolve só o link de A, `[]` quando só B tem link, e o serviço recebe `request.apiKeyUserId`; em `products.service.spec.ts`, `findRandomApproved(categoryId, userId)` pede `affiliateLinks` com `where: { userId }`, e as respostas de `findAll`, `findOne` e `getStats` não têm `suggestedByUserId`, `findOne` não tem `likes` nos feedbacks mas tem `_count.likes`, e os campos consumidos pelo frontend continuam presentes. Verificar com `yarn --cwd packages/backend test products public-products` (falham)
- [x] 2.2 Corrigir `products.service.ts` (`select` explícito e público para `findAll`, `findOne`, `getStats`; `findRandomApproved` com `userId`) e `public-products.controller.ts` (`@Req()` ou decorator existente para `apiKeyUserId`). Manter o filtro `APPROVED` e o 404 de produto não aprovado. Verificar com `yarn --cwd packages/backend test products public-products && yarn --cwd packages/backend type-check`
- [ ] 2.3 Revisão de segurança do grupo 2. Verificar com a skill `security-review` (sem achado aberto)

## 3. Feedback (agente `backend`)

- [x] 3.1 Testes vermelhos em `feedback.service.spec.ts`: `findAll`, `findOne`, `create`, `update` e `getStats` pedem `product` com `select` de `id` e `name`; `findAll` e `getStats.recentFeedbacks` usam `where.product.status = 'APPROVED'`; `findOne` e `toggleLike` de feedback de produto não aprovado lançam `NotFoundException`; `create`, `update` e `findOne` não pedem `likes` com `userId` (só `_count`). Verificar com `yarn --cwd packages/backend test feedback.service` (falham)
- [x] 3.2 Corrigir `feedback.service.ts` com uma constante `FEEDBACK_PRODUCT_SELECT` e o filtro de status; manter `likedByMe` em `findAll`. Verificar com `yarn --cwd packages/backend test feedback && yarn --cwd packages/backend type-check`
- [ ] 3.3 Revisão de segurança do grupo 3. Verificar com a skill `security-review` (sem achado aberto)

## 4. Vendas: logs de admin e feed público (agente `backend`)

- [x] 4.1 Testes vermelhos em `automation/sales-posts.service.spec.ts` e `sales-posts.controller.spec.ts`: `findAllLogsForAdmin` com papel `ADMIN` pede `connection.user` com `id`, `name`, `email`; com `ANALYST`, sem `email`; `getPublicFeed` não pede `user`; o controller passa `user.userId` e o serviço relê o papel do banco. Verificar com `yarn --cwd packages/backend test sales-posts` (falham)
- [x] 4.2 Corrigir `sales-posts.service.ts` (dois selects por papel; feed sem `user`) e `sales-posts.controller.ts` (`@CurrentUser()` na rota `admin/logs`). Verificar com `yarn --cwd packages/backend test sales-posts && yarn --cwd packages/backend type-check`
- [ ] 4.3 Revisão de segurança do grupo 4. Verificar com a skill `security-review` (sem achado aberto)

## 5. Frontend: e-mail opcional no log de bots (agente `frontend`)

- [x] 5.1 Teste vermelho em `components/bots/bots-admin-page.test.tsx` (criar): log sem `connection.user.email` mostra só o nome, sem `()`. Verificar com `yarn --cwd packages/frontend test bots-admin-page` (falha)
- [x] 5.2 Em `bots-admin-page.tsx`, tipar `email?: string` e renderizar ` (email)` só quando existir. Verificar com `yarn --cwd packages/frontend test bots-admin-page && yarn --cwd packages/frontend type-check`

## 6. Regressão transversal e fechamento (agente `backend`)

- [x] 6.1 Criar `src/modules/response-leaks.spec.ts` (ou ao lado de cada serviço) que percorre as respostas simuladas de campanhas, produtos públicos, feedback, feed público e logs de admin e falha se achar a chave `credential`, `suggestedByUserId` ou `userId` alheio em `affiliateLinks`. Rodá-lo antes do grupo 1 para registrar a falha e ao final para ver passar. Verificar com `yarn --cwd packages/backend test response-leaks`
- [ ] 6.2 Suíte completa, type-check e lint sem reescrever arquivos. Verificar com `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check && yarn --cwd packages/frontend test`
- [x] 6.3 Confirmar que `add-specs-for-untested-modules` não foi duplicada: `git diff --stat` não toca `modules/social-connections`. Verificar com `git diff --stat -- packages/backend/src/modules/social-connections packages/backend/src/modules/automation/social-connections` (vazio)

## Workflow follow-up

`qa` valida pela API: com duas contas e um produto com link das duas, `GET /campaigns/:id` da conta A não mostra o `generatedUrl` da B nem `credential`; `GET /public-api/products/random` com a chave de A nunca devolve link da B; `GET /products/:id` sem `likes[]`; `GET /feedback?productId=<PENDING>` vem vazio; `admin/logs` como ANALYST sem e-mail; `feed/public` sem `user`. Análise do `devops`: nenhuma env nem migration. Avisar integradores da API sobre os campos removidos. Arquivar a change só após a revisão (`openspec archive`).
