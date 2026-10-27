## Why

Várias respostas do backend devolvem mais do que o chamador deveria ver, quase sempre por `include: true` em vez de
`select` explícito. Confirmado lendo o código:

- **Campanhas devolvem dados de outros usuários e a credencial cifrada.** `CAMPAIGN_DETAIL_INCLUDE`
  (`campaigns/campaigns.service.ts`, linhas 15-19) usa `connection: true` e
  `products: { include: { product: { include: { affiliateLinks: true } } } }`. Ele alimenta `create`, `findAll`,
  `findOne` (`GET /campaigns/:id`) e `update`. Efeitos: (1) `connection.credential` (texto cifrado do token do bot ou
  webhook) sai na resposta; (2) para um produto popular, `affiliateLinks` traz **todos** os links de todos os
  usuários, com `userId`, `input` e `generatedUrl`, isto é, a tag de afiliado dos concorrentes; (3) o produto
  inteiro, com `suggestedByUserId`.
- **API pública por chave vaza o link de qualquer usuário.** `ProductsService.findRandomApproved`
  (`products/products.service.ts`, linha ~333) seleciona `affiliateLinks: { take: 1 }` sem `where: { userId }`;
  `GET /public-api/products/random` devolve `generatedUrl` e marketplace do link de quem calhar de ser o primeiro.
- **Rotas públicas e amplas com campo desnecessário.**
  - `GET /products/:id` (público): `likes: true` dentro de cada feedback devolve as linhas de curtida, com o `userId`
    de cada pessoa que curtiu (`products.service.ts`, linha 163). `GET /products`, `GET /products/:id` e
    `GET /products/stats` (todos públicos) devolvem o produto inteiro, com `suggestedByUserId` (id interno de quem
    sugeriu).
  - `feedback/feedback.service.ts`: `product: true` em `create` (51), `findAll` (80), `findOne` (139), `update` (177)
    e `getStats` (223). Para qualquer usuário logado isso mostra o produto inteiro (inclusive `PENDING`, `REJECTED` e o
    `suggestedByUserId`); `findAll` e `findOne` não filtram por produto aprovado, então os feedbacks de produto
    pendente são legíveis; `update` devolve `likes: true` (linhas com `userId`); `findOne` lista todos que curtiram.
  - `automation/sales-posts.service.ts`: `ADMIN_LOG_SELECT` (linhas 34-45) devolve nome **e e-mail** do dono de cada
    conexão para `ADMIN` e `ANALYST` (rota `admin/logs`); `getPublicFeed` (242-262, rota **pública**) devolve o nome
    do usuário autor de cada post.

Quem sente: usuários cujos links, tags e identidade vazam para concorrentes e para a internet; o dono da plataforma
(credencial cifrada saindo por API). O risco da credencial é baixo (está cifrada com chave que não sai do servidor),
mas não há razão para ela sair; a tag de afiliado é diretamente monetizável.

## What Changes

- Campanhas: respostas com `select` explícito; `connection` sem `credential`; `affiliateLinks` filtrado por
  `where: { userId }` do solicitante e só com `id`, `marketplace` e `generatedUrl`; produto sem `suggestedByUserId`.
  A execução da campanha (`runOnce`) continua publicando: lê a credencial por consulta própria, escopada por
  `userId`, no ponto de uso.
- `findRandomApproved` recebe o `userId` dono da chave (`request.apiKeyUserId`) e só devolve link desse usuário
  (vazio se não houver); nunca o de terceiros.
- `GET /products`, `/products/:id` e `/products/stats` deixam de devolver `suggestedByUserId`; os feedbacks do
  detalhe do produto deixam de trazer `likes` (fica `_count.likes`).
- Feedback: `product` vira `select` mínimo (`id`, `name`); `likes` com `userId` sai de `create`, `update` e
  `findOne`; leituras (`findAll`, `findOne`, `recentFeedbacks` de `getStats`) e `toggleLike` só enxergam feedback de
  produto `APPROVED`.
- Vendas: `admin/logs` devolve o e-mail do dono só para `ADMIN` (`ANALYST` recebe `id` e `name`); o feed público
  deixa de devolver `user`. O frontend de bots deixa de imprimir o e-mail quando ele não vem (grupo pequeno).
- Teste de regressão que percorre as respostas listadas e falha se aparecer qualquer chave `credential`,
  `suggestedByUserId` ou `userId` alheio.
- Fora de escopo: `POST /social-connections` e a credencial lá (já corrigidos pela change
  `add-specs-for-untested-modules`, tarefa 2.2; **não duplicar**); `modules/automation/social-connections` (já usa
  `select`; conferido); `user.id` do autor de feedback (necessário à interface e público por natureza de uma review);
  o conteúdo `salesPost.message` e `errorMessage` no log de admin; `affiliateLink.generatedUrl` do próprio autor no feed
  público (é o conteúdo do post); consolidar os dois controllers de conexão social.

## Capabilities

### New Capabilities
- `response-data-minimization`: o que cada resposta do backend pode conter sobre outros usuários e sobre segredos.

### Modified Capabilities
<!-- nenhuma: `owned-resource-writes` trata de escrita; esta trata de leitura -->

## Impact

- **Backend**: `campaigns/campaigns.service.ts`, `products/products.service.ts`, `products/public-products.controller.ts`,
  `feedback/feedback.service.ts`, `automation/sales-posts.service.ts`, `automation/sales-posts.controller.ts`
  (passa o papel ao serviço).
- **Frontend** (mínimo): `components/bots/bots-admin-page.tsx` (e-mail opcional). Os demais consumidores foram
  conferidos: o frontend usa `campaign.connection.platform` e `campaign.products.length`, `feedback.product.name` e
  `_count.likes`, e nenhum `likes[]` nem `suggestedByUserId`.
- **API**: remoção de campos (`connection.credential`, `affiliateLinks[].userId|input` de terceiros, `likes[]`,
  `suggestedByUserId`, `connection.user.email` para `ANALYST`, `user` no feed público); 404 para feedback de produto
  não aprovado. Integradores externos que liam esses campos precisam ser avisados (a API por chave não expunha
  `suggestedByUserId`, ver `public-products.controller.ts`).
- Sem migração, sem env nova.
- Coordenação: `add-specs-for-untested-modules` (credencial em `social-connections`) e `fix-feedback-integrity`
  (também toca `feedback.service.ts`: `create` e `update`; aplicar em sequência e rebasear, ver `design.md`).
