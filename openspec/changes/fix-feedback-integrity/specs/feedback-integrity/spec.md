# Spec Delta

## Purpose

Garante que cada usuário tenha no máximo uma review por produto, que a review nunca mude de produto depois de criada
e que só produtos aprovados possam ser avaliados, para que a nota média e a lista de reviews não sejam fabricadas.

## ADDED Requirements

### Requirement: Uma review por usuário por produto garantida pelo banco
O banco SHALL ter restrição única sobre (`userId`, `productId`) em `Feedback` (índice `Feedback_userId_productId_key`), e `FeedbackService.create` SHALL tratar a violação (`P2002`) como `ForbiddenException('Você já deu feedback para este produto')`, de modo que duas requisições concorrentes do mesmo usuário para o mesmo produto gravem no máximo uma review.

#### Scenario: Segunda review do mesmo produto
- **WHEN** o usuário já tem review no produto P e chama `create` para P de novo (o `create` do Prisma rejeita com `P2002`)
- **THEN** o serviço lança `ForbiddenException` com a mensagem `Você já deu feedback para este produto`

#### Scenario: Corrida entre duas requisições
- **WHEN** duas chamadas concorrentes de `create` para o mesmo usuário e produto são feitas com `Promise.allSettled` e o segundo `create` rejeita com `P2002`
- **THEN** exatamente uma resolve com a review e a outra é rejeitada com `ForbiddenException`

#### Scenario: Restrição no banco
- **WHEN** se tenta inserir por SQL duas linhas de `Feedback` com o mesmo `userId` e `productId`
- **THEN** a segunda falha com violação de unicidade (`Feedback_userId_productId_key`)

#### Scenario: Outros erros não são mascarados
- **WHEN** o `create` do Prisma rejeita com um erro que não é `P2002`
- **THEN** o erro original é propagado e não vira `ForbiddenException`

#### Scenario: Produtos diferentes
- **WHEN** o mesmo usuário cria review em dois produtos diferentes
- **THEN** as duas são gravadas

### Requirement: A review não muda de produto nem de autor
`UpdateFeedbackDto` SHALL aceitar somente `rating` (número de 1 a 5) e `comment` (texto não vazio), com as mesmas regras do `CreateFeedbackDto`, ambos opcionais, e `PATCH /feedback/:id` SHALL responder 400 quando o corpo trouxer qualquer outro campo, em especial `productId` e `userId`. `FeedbackService.update` SHALL gravar somente `rating` e `comment`, mesmo que receba um objeto com campos extras.

#### Scenario: Tentativa de mover a review
- **WHEN** `PATCH /feedback/:id` recebe `{ "productId": "<outro uuid>" }` (com `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })`)
- **THEN** a resposta é 400 e `feedback.update` não é chamado

#### Scenario: Edição legítima
- **WHEN** o dono envia `PATCH /feedback/:id` com `{ "rating": 4, "comment": "melhor depois de um mês" }`
- **THEN** a resposta é 200 e `feedback.update` recebe `data` igual a `{ rating: 4, comment: "melhor depois de um mês" }`

#### Scenario: Defesa em profundidade no serviço
- **WHEN** `FeedbackService.update` é chamado com um objeto que, por falha de validação, contém `productId` e `userId`
- **THEN** `feedback.update` recebe `data` sem `productId` nem `userId`

#### Scenario: Dono continua obrigatório
- **WHEN** um usuário diferente do dono envia o `PATCH`
- **THEN** a resposta é 403 e nada é gravado

### Requirement: Só produto aprovado pode ser avaliado
`FeedbackService.create` SHALL responder 404 (`Produto não encontrado`) sem gravar quando o produto não existe ou o `status` não é `APPROVED`, e a checagem SHALL ocorrer antes do `create`.

#### Scenario: Produto pendente, rejeitado ou arquivado
- **WHEN** `create` é chamado para um produto com status `PENDING`, `REJECTED` ou `ARCHIVED`
- **THEN** lança `NotFoundException` e `feedback.create` não é chamado

#### Scenario: Produto inexistente
- **WHEN** `create` é chamado para um `productId` que não existe
- **THEN** lança `NotFoundException` (mesma resposta do caso anterior)

#### Scenario: Produto aprovado
- **WHEN** `create` é chamado para um produto `APPROVED` sem review do usuário
- **THEN** a review é gravada com `userId` do autenticado

### Requirement: A migration trata duplicatas existentes sem apagar o que não é duplicata
A migration que cria a restrição única SHALL, antes de criá-la, remover somente as reviews excedentes de cada par (`userId`, `productId`) mantendo a mais antiga (`createdAt` crescente, desempate por `id`), SHALL ser aplicada com `prisma migrate deploy` e SHALL NOT usar `migrate reset` nem apagar migrations anteriores.

#### Scenario: Banco com duplicatas
- **WHEN** a migration roda sobre um banco com 3 reviews do mesmo usuário no mesmo produto e 2 reviews únicas de outros pares
- **THEN** sobra 1 review do par duplicado (a mais antiga), as 2 únicas permanecem, e a restrição é criada sem erro

#### Scenario: Banco sem duplicatas
- **WHEN** a migration roda sobre um banco sem duplicatas
- **THEN** nenhuma linha é apagada e a restrição é criada

#### Scenario: Verificação prévia
- **WHEN** o executor roda a consulta de contagem de pares duplicados antes de aplicar
- **THEN** o resultado fica registrado na PR (zero ou a lista de pares afetados) e, se maior que zero, existe backup do banco feito antes da migração

### Requirement: Violação de unicidade tem helper compartilhado
A detecção de violação de unicidade (`P2002`) SHALL ficar em um único helper em `shared/prisma/` usado por `FeedbackService` e `CampaignsService`, sem cópia local da função.

#### Scenario: Sem duplicação
- **WHEN** se busca por `'P2002'` em `packages/backend/src` fora de `*.spec.ts`
- **THEN** a ocorrência está só no helper compartilhado
