## Why

O chat (#856) ainda não tem ferramenta real: `DEFAULT_CHAT_TOOLS` é `[]`. Esta change (parte back #882) entrega
`pesquisar_produto` e `tendencias_mercado` pelos conectores oficiais e pelos dados do próprio usuário, com resposta
sempre acompanhada de fonte e com o resultado externo tratado só como dado (defesa de prompt injection).
Empilhada sobre #946 (streaming e persistência).

## What Changes

- `pesquisar_produto {query, marketplace?}`: só via `OfferSearchProvider.searchOffers` (hoje só Shopee, GraphQL, host fixo),
  com a credencial do usuário (`MarketplaceTagsService.getDecryptedTag(userId, 'SHOPEE')`). Novo
  `marketplace/marketplace-search.service.ts` (userId -> credencial -> registry -> busca; página 1, teto fixo de 5 a 8
  itens; 429 mapeado) e type guard `isOfferSearchProvider`. Não cria `Product`, não faz scraping, não lê página de loja
  (BR-MON-006 não se aplica).
- `tendencias_mercado {category?}`: só dos cliques do próprio usuário (`AnalyticsService.getUserClicksByCategory`,
  `isBot=false`, links dele). Sem dado: `available:false`, nunca número inventado. A descrição ao modelo diz "seus dados".
- Fontes: ferramenta pode declarar `toSources(output)`; o agente coleta, deduplica, limita a 20 e emite o evento aditivo
  `{type:'sources', sources}` antes de `end`; o `ChatbotService` persiste as mesmas fontes na mensagem do assistente
  (hoje `sources: []`). Fonte nunca vem de texto do modelo. `ChatSource` ganha `imageUrl?` (só https), `price?`
  (string pt-BR formatada no servidor) e `store?` (<=60). Mudança de contrato aditiva; Stella espelha em
  `frontend/src/lib/chat/contract.ts` (passo dela).
- Injeção: título passa por `sanitizeChatText` + remoção de zero-width/bidi, espaços colapsados, teto 120.
- Fiação: `DEFAULT_CHAT_TOOLS` vira fábrica DI no `ChatbotModule`, importando `MarketplaceModule` e `AnalyticsModule`.
- Novas regras: BR-CHAT-014 (pesquisa) e BR-CHAT-015 (fonte e dado externo) em `docs/business-rules/CHATBOT.md` e no catálogo.

Fora de escopo: busca em ML/Amazon/AliExpress/eBay/JD; tendência agregada entre usuários; criar `Product`; mapear
"Usar este produto" para `productId` de `gerar_anuncio` (#858, issue de follow-up a abrir); cota por plano (BR-CHAT-008);
cache Redis.

## Capabilities

### New Capabilities
- `chatbot-research-tools`: ferramentas de pesquisa e tendências, fontes e defesa de injeção.

### Modified Capabilities
- Nenhuma em `openspec/specs/` (contrato e núcleo estão em changes ainda não arquivadas; esta estende `ChatSource` e o
  stream de forma aditiva).

## Impact

- `packages/backend/src/modules/marketplace/` (novo service, guard, export no módulo), `modules/chatbot/tools/`,
  `agent/` (coleta de fontes, evento, prompt), `contract/` (`ChatSource`, evento `sources`), `chatbot.service.ts`,
  `chatbot.module.ts`.
- Sem migração, sem env nova. Frontend: só espelho do contrato (fora desta change).
- Risco: o schema GraphQL da Shopee no provider é inferido ("validar no Explorer antes de produção"). Passo do dono:
  validar com conta Shopee real em staging antes de ligar `CHATBOT_ENABLED`.
