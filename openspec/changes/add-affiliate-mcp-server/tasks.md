# Tasks

## 1. API pública de produtos (backend)

- [x] 1.1 Em `ProductsService`, adicionar leitura enxuta de produto aprovado (select explícito, sem feedbacks, sem gravar `ProductViewLog`, 404 para não aprovado ou inexistente); verificar com teste em `products.service.spec.ts` cobrindo aprovado, pendente/rejeitado/arquivado, id inexistente e ausência de gravação de view
- [x] 1.2 Em `PublicProductsController`, adicionar `GET public-api/products` (reusa `findAll`, `page`≥1, `limit` 1..50 com padrão 10, tratando valor não numérico) e `GET public-api/products/:id`, mantendo `random` declarado antes de `:id`; verificar com spec do controller (limite acima de 50 vira 50, `limit=abc` usa o padrão, `random` continua respondendo) e `yarn --cwd packages/backend type-check`

## 2. API pública de links e métricas (backend)

- [x] 2.1 Criar `public-affiliate-links.controller.ts` (`GET public-api/affiliate-links`, usa `request.apiKeyUserId`) com o mesmo bloco de guards/interceptor/throttle do controller público existente, e importar `ApiKeysModule` em `AffiliateLinksModule`; verificar com spec que o `userId` passado ao service é o da chave e que um `userId` na query é ignorado
- [x] 2.2 Criar `public-analytics.controller.ts` com `stats`, `clicks-by-marketplace`, `top-products` e `affiliate-links` sob `public-api/analytics`, e importar `ApiKeysModule` em `AnalyticsModule`; verificar com spec que cada rota delega ao método certo com o `userId` da chave e retorna listas vazias/totais zerados para dono sem links
- [x] 2.3 Provar o contrato de autenticação nas rotas novas (sem header → 401, chave na query → 401, chave revogada/expirada → 401 com a mesma mensagem, plano sem API → 403, POST/PUT/PATCH/DELETE → 404) com teste e2e em `packages/backend/test/` ou, se o e2e não cobrir `public-api` hoje, com `curl` contra o backend local em `http://127.0.0.1:3001/api/v1` e o resultado registrado na descrição do PR
- [x] 2.5 Remover `suggestedByUserId` da listagem pública de produtos (só no controller público); verificar com spec do controller que o campo não aparece e que a rota JWT `/products` não mudou
- [x] 2.6 Agrupar `getUserClicksByMarketplace` por marketplace (soma, ordem decrescente, mesmo formato); verificar com teste de dois links no mesmo marketplace virando uma entrada e conferindo os consumidores no frontend
- [x] 2.7 Registrar no log da chave as recusas 403 (plano, assinatura, cota) e 429 depois da identificação da chave, reaproveitando a escrita do `ApiKeyAuditInterceptor`; verificar em `public-api.http.spec.ts` que 403/429 gravam o log e 401 não grava
- [x] 2.4 Documentar as rotas novas e o fluxo de gerar/revogar chave em `docs/` (novo `docs/PUBLIC_API.md`) e adicionar a linha no índice `docs/README.md`; verificar que cada exemplo `curl` do doc roda como escrito

## 3. Pacote `packages/mcp`: base e cliente HTTP

- [x] 3.1 Criar `packages/mcp` (`package.json` com `build`, `dev`, `test`, `type-check`, `clean`, `bin: affiliate-mcp`; `tsconfig` com `module`/`moduleResolution` `node16`; Jest com ts-jest) e instalar `@modelcontextprotocol/sdk` e `zod`; verificar com `yarn install` na raiz e `yarn nx run @projeto-feedback-prod/mcp:type-check` (conferir o nome do projeto Nx) passando em um `src/index.ts` vazio
- [x] 3.2 Conferir na versão instalada do SDK a API real de `McpServer`, `registerTool` (formato de `inputSchema` e `annotations`) e `StdioServerTransport` e ajustar `design.md` se divergir do assumido; verificar com um import compilando em `src/server.ts`
- [x] 3.3 Implementar `src/config.ts` (zod: `AFFILIATE_API_KEY` não vazia, `AFFILIATE_API_URL` http(s) válida, sem barra final) com falha cedo e mensagem em stderr; verificar com testes: configuração completa, chave ausente, URL inválida, e que a mensagem de erro nunca contém o valor da chave
- [x] 3.4 Implementar `src/api-client.ts` (`fetch` injetável, header `X-API-Key`, timeout, mapeamento de 401/403/404/429/rede/timeout para erros em português, sem retry automático, sem a chave nas mensagens); verificar com testes usando `fetch` falso para cada status e para timeout

## 4. Pacote `packages/mcp`: ferramentas e servidor

- [x] 4.1 Implementar `src/tools.ts` com as 7 ferramentas (`list_products`, `get_product`, `list_affiliate_links`, `get_metrics_overview`, `get_clicks_by_marketplace`, `get_top_products`, `get_link_performance`), validação zod antes da requisição (uuid, `limit` ≤ 100, `page` ≥ 1) e truncamento `{ items, total, truncated }` com o comentário `shortcut:` do design; verificar com testes de handler: parâmetro inválido não chama o `fetch`, lista maior que o limite trunca e informa o total, lista que cabe não trunca
- [x] 4.2 Implementar `src/server.ts` e `src/index.ts` (registro das ferramentas com `readOnlyHint`, transporte stdio, logs só em stderr, saída não zero em falha de config); verificar com teste de fumaça que sobe o servidor, lista exatamente as 7 ferramentas todas somente leitura e que chamar uma ferramenta inexistente retorna erro
- [x] 4.3 Escrever `packages/mcp/README.md` (gerar chave dedicada com expiração, variáveis de ambiente, trecho de configuração para Claude Desktop e Claude Code, limitações da v1 e aviso de que a chave fica em texto no JSON do cliente) e linkar no `docs/README.md`; verificar seguindo o README do zero em uma máquina limpa de config e conseguindo chamar `list_products`

## 5. Verificação integrada

- [x] 5.1 Com backend e Postgres/Redis locais rodando (`127.0.0.1`), conectar o MCP a um cliente real (MCP Inspector ou Claude Code) usando uma chave de teste e executar as 7 ferramentas; verificar que os dados batem com o painel do mesmo usuário e que nenhum `ProductViewLog` novo é criado por `get_product`
- [x] 5.2 Revogar a chave e repetir uma chamada; verificar que a ferramenta devolve o erro orientando a gerar nova chave e que o processo do MCP continua vivo
- [x] 5.3 Rodar `yarn type-check`, `yarn test` e `yarn --cwd packages/backend lint:check` (não usar `yarn lint`, que reescreve arquivos) e confirmar que passam (no Windows: o `node_modules` é instalado por ele, ver `docs/DEVELOPMENT.md`)
- [x] 5.4 Confirmar com `git diff --stat` que nenhum arquivo de migração nem `schema.prisma` foi alterado

## Workflow follow-up

- Abrir a change seguinte para escopos de chave de API e ferramentas de escrita (rascunhos de post) antes de qualquer ferramenta que altere dados.
- Arquivar esta change depois da revisão do PR e conferir o resultado arquivado.
