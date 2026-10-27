# Spec Delta

## Purpose

Define o que as respostas do backend podem conter sobre outros usuários e sobre segredos: só o mínimo que a rota
precisa, com `select` explícito, nunca credencial e nunca recurso de terceiros.

## ADDED Requirements

### Requirement: Respostas de campanha não trazem credencial nem dado de terceiros
`POST /campaigns`, `GET /campaigns`, `GET /campaigns/:id` e `PUT /campaigns/:id` SHALL devolver `connection` somente com `id`, `platform`, `label` e `isActive`, e SHALL NOT conter a chave `credential` em nenhum nível da resposta. Cada `products[].product.affiliateLinks` SHALL conter apenas links cujo `userId` é o do solicitante, apenas com `id`, `marketplace` e `generatedUrl`. O produto SHALL NOT trazer `suggestedByUserId`.

#### Scenario: Link de concorrente não aparece
- **WHEN** o usuário A consulta `GET /campaigns/:id` de uma campanha cujo produto tem um link de A e um link de B
- **THEN** `affiliateLinks` tem exatamente o link de A, e o `generatedUrl` e o `userId` de B não aparecem em lugar nenhum da resposta

#### Scenario: Sem link próprio
- **WHEN** o usuário A consulta uma campanha cujo produto só tem links de outros usuários
- **THEN** `affiliateLinks` é `[]`

#### Scenario: Credencial nunca sai
- **WHEN** qualquer um dos quatro endpoints responde para uma campanha com conexão
- **THEN** `JSON.stringify(resposta)` não contém a chave `credential`, e a consulta ao banco usa `select` na conexão (não `connection: true`)

#### Scenario: Consulta escopada
- **WHEN** o serviço monta a consulta de campanhas
- **THEN** `affiliateLinks` é pedido com `where: { userId: <solicitante> }` e `select` explícito

### Requirement: Executar uma campanha continua publicando com a credencial do dono
`CampaignsService.runOnce` SHALL obter a credencial da conexão por consulta própria escopada por `userId` no ponto de publicar, e SHALL NOT depender de a credencial estar no objeto de detalhe da campanha.

#### Scenario: Publicação com credencial
- **WHEN** `runOnce` é chamado para uma campanha `ACTIVE` do usuário A em modo automático
- **THEN** o publisher recebe a credencial decifrada de uma conexão buscada com `where: { id: <connectionId>, userId: A }`

#### Scenario: Conexão de outro dono
- **WHEN** a consulta de credencial não encontra conexão do usuário (por exemplo, trocada de dono)
- **THEN** `runOnce` lança 404 e o publisher não é chamado

### Requirement: A API pública por chave só devolve link do dono da chave
`GET /public-api/products/random` SHALL devolver em `affiliateLinks` somente links com `userId` igual ao dono da chave (`request.apiKeyUserId`), e uma lista vazia quando o dono não tem link para o produto. Nenhum link de outro usuário SHALL ser devolvido.

#### Scenario: Link próprio
- **WHEN** a chave de A chama `/public-api/products/random` e A tem link para o produto sorteado
- **THEN** `affiliateLinks` contém o link de A

#### Scenario: Só há link de terceiros
- **WHEN** a chave de A chama a rota e só B tem link para o produto sorteado
- **THEN** `affiliateLinks` é `[]` e o `generatedUrl` de B não aparece

#### Scenario: Consulta escopada
- **WHEN** `findRandomApproved(categoryId, userId)` monta a consulta
- **THEN** o `select` de `affiliateLinks` inclui `where: { userId }`

### Requirement: Rotas públicas de produto não expõem identidade interna nem curtidas por pessoa
`GET /products`, `GET /products/:id` e `GET /products/stats` SHALL NOT devolver `suggestedByUserId`, e `GET /products/:id` SHALL devolver em cada feedback somente a contagem `_count.likes`, nunca a lista de curtidas com `userId`. As demais propriedades que o frontend consome (`id`, `name`, `description`, `categoryId`, `category`, `status`, `price`, `originalPrice`, `imageUrl`, `createdAt`, `updatedAt`, `_count`) SHALL continuar presentes.

#### Scenario: Detalhe de produto
- **WHEN** `GET /products/:id` é chamado para um produto aprovado com feedbacks curtidos
- **THEN** a resposta não contém `suggestedByUserId` nem a chave `likes` em nenhum feedback, e cada feedback tem `_count.likes`

#### Scenario: Listagem e estatísticas
- **WHEN** `GET /products` e `GET /products/stats` respondem
- **THEN** nenhum produto traz `suggestedByUserId` e os campos consumidos pelo frontend continuam presentes

#### Scenario: Produto não aprovado continua invisível
- **WHEN** `GET /products/:id` é chamado para um produto que não está `APPROVED`
- **THEN** a resposta é 404

### Requirement: Feedback mostra só o produto mínimo e só de produto aprovado
As respostas de `create`, `findAll`, `findOne`, `update` e `getStats` de feedback SHALL trazer `product` somente com `id` e `name`, SHALL NOT trazer linhas de curtida com `userId` (apenas `_count.likes`, e `likedByMe` onde já existe), e as leituras (`findAll`, `findOne`, `recentFeedbacks`) e `toggleLike` SHALL tratar feedback de produto que não está `APPROVED` como inexistente.

#### Scenario: Produto mínimo
- **WHEN** `GET /feedback` responde com feedbacks de produtos aprovados
- **THEN** cada `feedback.product` tem exatamente as chaves `id` e `name`

#### Scenario: Feedback de produto pendente
- **WHEN** um usuário logado chama `GET /feedback?productId=<produto PENDING>`
- **THEN** a lista vem vazia e `meta.total` é 0

#### Scenario: Detalhe de feedback de produto pendente
- **WHEN** `GET /feedback/:id` é chamado para um feedback de produto `PENDING`
- **THEN** a resposta é 404

#### Scenario: Curtir feedback de produto não aprovado
- **WHEN** `POST /feedback/:id/like` é chamado para feedback de produto não aprovado
- **THEN** a resposta é 404 e nada é gravado

#### Scenario: Sem quem curtiu
- **WHEN** `GET /feedback/:id` e `PATCH /feedback/:id` respondem
- **THEN** não há chave `likes` com `userId` na resposta e `_count.likes` está presente

### Requirement: Logs de publicação limitam dado pessoal por papel
`GET /automation/posts/admin/logs` SHALL incluir o e-mail do dono da conexão somente para o papel `ADMIN`; para `ANALYST` SHALL incluir apenas `id` e `name`. `GET /automation/posts/feed/public` SHALL NOT devolver `user` (nem nome nem id).

#### Scenario: Admin
- **WHEN** um `ADMIN` chama `admin/logs`
- **THEN** `connection.user` traz `id`, `name` e `email`

#### Scenario: Analista
- **WHEN** um `ANALYST` chama `admin/logs`
- **THEN** `connection.user` traz `id` e `name` e a chave `email` não existe

#### Scenario: Feed público
- **WHEN** `GET /automation/posts/feed/public` é chamado sem login
- **THEN** cada item traz `id`, `message`, `imageUrl`, `createdAt` e `affiliateLink` (`generatedUrl`, `marketplace`), e nenhuma chave `user`

#### Scenario: Interface do admin sem e-mail
- **WHEN** o frontend renderiza um log sem `connection.user.email`
- **THEN** o texto mostra só o nome, sem parênteses vazios

### Requirement: Regressão automática contra vazamento de credencial e identidade
Um teste automatizado SHALL percorrer as respostas de campanhas, produtos públicos, feedback, feed público e logs de admin e SHALL falhar se encontrar a chave `credential`, a chave `suggestedByUserId` ou um `userId` diferente do solicitante em `affiliateLinks`.

#### Scenario: Teste vermelho antes da correção
- **WHEN** o teste de regressão roda contra o código atual
- **THEN** falha apontando `credential` em campanha e `suggestedByUserId` em produto
