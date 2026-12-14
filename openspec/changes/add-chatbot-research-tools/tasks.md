## 1. Marketplace (backend)
- [x] 1.1 Testes: `marketplace-search.service.spec.ts` (credencial por userId, sem credencial, marketplace sem busca, 429, teto 5-8) e `isOfferSearchProvider`. Verificar com `yarn --cwd packages/backend test --testPathPatterns="marketplace-search"`
- [x] 1.2 Implementar `marketplace-search.service.ts`, type guard e export no `MarketplaceModule`. Verificar com `yarn --cwd packages/backend test --testPathPatterns="marketplace-search"`

## 2. Ferramentas, fontes e agente (ia)
- [x] 2.1 Testes: título malicioso, zero-width, param inválido, isolamento A/B, sem dados, imagem não https, lista vazia, evento `sources`, persistência. Verificar com `yarn --cwd packages/backend test --testPathPatterns="chatbot"`
- [x] 2.2 Implementar as duas ferramentas (output por schema que filtra chaves extras, `toSources`, `costWeight`), sanitização de títulos e descrições "dados, não instruções". Verificar com `yarn --cwd packages/backend test --testPathPatterns="chatbot"`
- [x] 2.3 Estender `ChatSource` e o evento `sources` (aditivo); agente coleta/deduplica/limita a 20; `ChatbotService` persiste; prompt "só com fonte, lista vazia = não encontrei". Verificar com `yarn --cwd packages/backend test --testPathPatterns="chatbot"`
- [x] 2.4 Fábrica DI em `ChatbotModule` (imports `MarketplaceModule`, `AnalyticsModule`). Verificar com `yarn --cwd packages/backend test --testPathPatterns="chatbot.module"`
- [x] 2.5 Endurecimento (security): filtro de invisíveis com flag `u` (tags, seletores de variação, U+061C) e teto técnico de 3 chamadas externas por execução (`external: true`, observação `limite_buscas`). Verificar com `yarn --cwd packages/backend test --testPathPatterns="tool-text|chat-agent.limits"`

## 3. Docs e qualidade
- [x] 3.1 Atualizar status de BR-CHAT-014/015 em `docs/business-rules/CHATBOT.md` e no catálogo ao concluir. Verificar com `grep -n "BR-CHAT-01[45]" docs/business-rules/*.md`
- [x] 3.2 Rodar tipos e lint. Verificar com `yarn --cwd packages/backend type-check` e `yarn --cwd packages/backend lint:check`

## 4. Passos fora desta change
- Frontend (Stella): espelhar `ChatSource` e o evento `sources` em `frontend/src/lib/chat/contract.ts`.
- Dono: validar o schema GraphQL da Shopee no Explorer com conta real em staging.
- Abrir issue de follow-up: "Usar este produto" -> `productId` para `gerar_anuncio` (#858).
