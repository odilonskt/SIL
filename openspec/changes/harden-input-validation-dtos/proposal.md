## Why

Entradas inválidas em endpoints autenticados viram 500 ou entram sem teto de tamanho (issues #81, #87, #88):

- **#87:** `POST /feedback` e `PATCH /feedback/:id` aceitam `rating` fracionário (`3.5`): o DTO só tem `@IsNumber() @Min(1) @Max(5)`, a coluna `Feedback.rating` é `Int` e o Prisma estoura, o que vira 500 em vez de 400. `UpdateFeedbackDto` herda via `PartialType`, então a correção no DTO de criação cobre os dois.
- **#88:** `GET /activity/me` com `page`/`limit` inválidos virava 500 (`NaN` no `skip`). Estado verificado em `develop` ao escrever esta change: o DTO `GetActivityQueryDto` (`@Type(() => Number) @IsInt() @Min(1)`, `limit` máx. 50, `page` máx. 100000), o controller com `@Query()` tipado, o service que não propaga `NaN` e a spec `activity.pagination.qa.spec.ts` (já em `it`, não mais `it.failing`) **já existem**. Esta change só confirma o critério, sem código novo para #88.
- **#81:** textos livres públicos sem `@MaxLength` (`comment` do feedback, `name`/`description` de produto, `name` do registro, `bio` do perfil) e `POST /products/suggest` sem teto por usuário: qualquer conta gratuita pode inchar o banco e a fila de moderação, e o único freio é o limite implícito do corpo da requisição. `create-content-template.dto.ts` já tem `MaxLength` em `develop`.

## What Changes

- `CreateFeedbackDto.rating`: `@IsInt()` além de `@Min(1) @Max(5)`; `comment`: `@MaxLength(2000)`. O `UpdateFeedbackDto` herda os dois.
- `CreateProductDto`/`UpdateProductDto`: `name` `@MaxLength(100)`, `description` `@MaxLength(2000)`.
- `RegisterDto.name`: `@MaxLength(100)`. `UpdateProfileDto.bio`: `@MaxLength(500)`.
- `ProductsService.suggest`: no máximo 10 sugestões por usuário em 24 h (contadas por `Product.suggestedByUserId` + `createdAt`, sem migration); acima disso responde 429 (`TOO_MANY_REQUESTS`) e não grava nada. O limite fica na service, então vale também para o assistente `/montarproduto` do Telegram (que já cai no `catch` genérico do wizard).
- Specs ao lado do código; a spec QA `feedback-rating.qa.spec.ts` passa de `it.failing` para `it` e cobre o limite exato e limite + 1.

## Capabilities

### New Capabilities
- `input-validation`: entradas inválidas ou acima do teto de tamanho nos endpoints públicos de texto livre são recusadas com 400, e a sugestão de produto tem teto diário por usuário.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de validação de DTO -->

## Impact

- `packages/backend/src/modules/{feedback,products,auth}/dto/*` e `products/products.service.ts`.
- Sem migração, sem variável de ambiente nova (limites são constantes nomeadas), sem mudança de contrato para clientes que já respeitam os limites; o frontend não é tocado.
- Fora de escopo: DTOs da automação (#71), `products` query DTO (`harden-public-endpoint-abuse`), tela de feedback/atividade no frontend.
- Limitação conhecida: o teto diário é uma contagem seguida de `create` (sem transação serializável); requisições paralelas no mesmo instante podem ultrapassar o teto em poucas unidades, o que o throttler global (120/min) já limita. Aceito para severidade baixa.
