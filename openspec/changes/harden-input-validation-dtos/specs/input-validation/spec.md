## ADDED Requirements

### Requirement: Nota de feedback é inteira entre 1 e 5
`POST /feedback` e `PATCH /feedback/:id` SHALL recusar com 400 qualquer `rating` que não seja inteiro entre 1 e 5, antes de chegar ao Prisma.

#### Scenario: Nota fracionária
- **WHEN** o usuário envia `rating: 3.5` em `POST /feedback` ou `PATCH /feedback/:id`
- **THEN** a resposta é 400 (nunca 500) e nada é gravado

#### Scenario: Notas nos limites
- **WHEN** o usuário envia `rating` 1 ou 5
- **THEN** a validação passa; `0` e `6` recebem 400

### Requirement: Textos livres públicos têm teto de tamanho
Os campos de texto livre SHALL ter `@MaxLength`: `Feedback.comment` 2000, `Product.name` 100, `Product.description` 2000, `RegisterDto.name` 100, `UpdateProfileDto.bio` 500. Isto vale também para os DTOs de atualização (`UpdateFeedbackDto`, `UpdateProductDto`).

#### Scenario: No limite exato
- **WHEN** o corpo traz um campo com exatamente o tamanho máximo
- **THEN** a validação passa

#### Scenario: Limite mais um
- **WHEN** o corpo traz um campo com o tamanho máximo + 1
- **THEN** a resposta é 400

### Requirement: Sugestão de produto tem teto diário por usuário
`ProductsService.suggest` SHALL permitir no máximo 10 sugestões por usuário numa janela de 24 horas (contadas por `suggestedByUserId` e `createdAt`) e SHALL responder 429 acima disso, sem criar o produto. O teto é por usuário autenticado: o `userId` vem do token, nunca do corpo.

#### Scenario: Dentro do teto
- **WHEN** o usuário tem 9 sugestões nas últimas 24 h e sugere mais uma
- **THEN** o produto é criado como `PENDING`

#### Scenario: Acima do teto
- **WHEN** o usuário já tem 10 sugestões nas últimas 24 h
- **THEN** a resposta é 429 e `product.create` não é chamado

### Requirement: Paginação de atividade recusa entrada inválida
`GET /activity/me` SHALL validar `page` (inteiro 1..100000) e `limit` (inteiro 1..50) por DTO e responder 400 para `abc`, `0`, `-1`, `1.5` e campos desconhecidos. Requisito já atendido em `develop`; esta change só o confirma.

#### Scenario: page não numérico
- **WHEN** o usuário chama `GET /activity/me?page=abc`
- **THEN** a resposta é 400, não 500
