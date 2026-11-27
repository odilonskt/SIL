# Tasks

Executor: `backend`. Testes primeiro (devem falhar), depois a correção. Rodar de `packages/backend`: `yarn test --testPathPattern=<nome>`, `yarn type-check`, `yarn lint:check` (nunca `yarn lint`).

## 1. Feedback (#87)

- [ ] 1.1 Em `feedback/dto/create-feedback.dto.spec.ts`, cobrir `rating` `3.5`/`0`/`6` (400), `1` e `5` (ok) e `comment` com 2000 (ok) e 2001 (400), via `ValidationPipe` com as opções de `main.ts`; também no `UpdateFeedbackDto` (`rating: 3.5` → 400). Verificar que falha antes da correção
- [ ] 1.2 `CreateFeedbackDto`: `@IsInt()` em `rating` e `@MaxLength(2000)` em `comment`; trocar `it.failing` por `it` em `feedback-rating.qa.spec.ts`. Verificar com `yarn test --testPathPattern=feedback`

## 2. Textos livres públicos (#81)

- [ ] 2.1 Specs de DTO com limite exato e limite + 1 para `CreateProductDto`/`UpdateProductDto` (`name` 100, `description` 2000), `RegisterDto.name` (100) e `UpdateProfileDto.bio` (500). Verificar que o `+1` falha antes da correção
- [ ] 2.2 Adicionar os `@MaxLength` (constantes nomeadas no topo de cada DTO). Verificar com `yarn test --testPathPattern='dto'`

## 3. Teto diário de sugestões (#81)

- [ ] 3.1 Em `products.service.spec.ts`, testar que a 11ª sugestão em 24 h lança `HttpException` 429 sem chamar `product.create`, que a 10ª passa, e que a contagem filtra por `suggestedByUserId` e `createdAt >= agora - 24h`
- [ ] 3.2 `ProductsService.suggest`: contar antes de criar; constante `MAX_SUGGESTIONS_PER_DAY = 10`. Verificar com `yarn test --testPathPattern=products.service`

## 4. Activity (#88)

- [ ] 4.1 Confirmar que `activity.pagination.qa.spec.ts` passa (DTO já em `develop`; nenhuma mudança de código). Verificar com `yarn test --testPathPattern=activity`

## 5. Validação final

- [ ] 5.1 `yarn type-check`, `yarn lint:check` e `yarn test` do backend passam

## Workflow follow-up

Revisão humana e merge manual; arquivar a change só depois (`openspec archive`).
