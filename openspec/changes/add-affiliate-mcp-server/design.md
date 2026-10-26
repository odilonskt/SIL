# Design

## Context

Ver `proposal.md` (Why). O estado atual que molda a abordagem:

- Prefixo global da API é `api/v1`; `ValidationPipe` global usa `whitelist` + `forbidNonWhitelisted`.
- Superfície por chave de API: `ApiKeyGuard` (header `X-API-Key`, recusa query string, plano `apiEnabled`, cota mensal,
  preenche `request.apiKeyUserId`), `ApiKeyThrottlerGuard` (limite por chave) e `ApiKeyAuditInterceptor`. O único
  consumidor hoje é `PublicProductsController` (`GET public-api/products/random`), exportados por `ApiKeysModule`.
- Os services já recebem `userId` e filtram por ele: `AffiliateLinksService.findAll`, e em `AnalyticsService`
  `getUserStats`, `getUserClicksByMarketplace`, `getUserTopProducts`, `getAffiliateLinkAnalytics`.
- O catálogo de produtos é compartilhado e curado (status `APPROVED`); `ProductsService.findAll` não tem efeito
  colateral, mas `findOne` grava `ProductViewLog` quando recebe ip/user-agent e devolve todos os feedbacks.
- `ApiKey` não tem escopos. `packages/*` já está em `workspaces`; o backend é `nohoist`, os demais pacotes não.
- `@modelcontextprotocol/sdk` 1.32.2 (versão atual no npm) é dual ESM/CJS, aceita `zod ^3.25 || ^4` (o backend usa
  zod 4) e usa `exports` com curinga (`./*` → `dist/cjs/*`).

## Goals / Non-Goals

**Goals:**
- Reaproveitar integralmente autenticação, plano, cota, rate limit e auditoria que já existem.
- Nenhuma regra de negócio nova e nenhuma consulta nova: cada rota pública delega a um método de service existente.
- MCP sem acesso a banco, sem importar código do backend; a API é o único contrato entre os dois.

**Non-Goals:**
- Escopos de chave de API, ferramentas de escrita, transporte HTTP/OAuth remoto, paginação nos endpoints de links
  e métricas, campanhas.

## Decisions

### 1. Pacote separado `packages/mcp` consumindo a API pública (não um módulo dentro do NestJS)

O servidor é um cliente fino com `fetch` (Node 22 no ambiente; SDK exige Node >= 18). Alternativa descartada:
embutir o MCP no backend e chamar os services direto. Seria menos código de rede, mas abre uma segunda porta de
autenticação no backend e contornaria guard, cota e auditoria que já protegem a superfície pública. Passar pela API
mantém um único caminho de autorização e faz o uso do MCP contar na cota como qualquer integração.

### 2. Endpoints novos, todos GET, sob `public-api/`, no mesmo padrão do controller existente

| Rota | Delegação | Observação |
|---|---|---|
| `GET public-api/products` | `ProductsService.findAll` | `page`≥1, `limit` 1..50 (default 10) forçados no controller |
| `GET public-api/products/:id` | novo método enxuto em `ProductsService` | só `APPROVED`, sem feedbacks, sem registrar view |
| `GET public-api/affiliate-links` | `AffiliateLinksService.findAll(apiKeyUserId)` | já devolve `shortUrl` |
| `GET public-api/analytics/stats` | `AnalyticsService.getUserStats` | |
| `GET public-api/analytics/clicks-by-marketplace` | `getUserClicksByMarketplace` | |
| `GET public-api/analytics/top-products` | `getUserTopProducts` | |
| `GET public-api/analytics/affiliate-links` | `getAffiliateLinkAnalytics` | |

Cada controller novo repete o bloco de decorators do `PublicProductsController` (`@Public()`, `ApiKeyGuard`,
`ApiKeyThrottlerGuard`, `ApiKeyAuditInterceptor`, `SkipThrottle({ default: true })`, `Throttle({ 'api-key': ... })`):
pular só um dos dois throttlers deixaria a rota limitada pelo outro (ver `packages/backend/CLAUDE.md`).
`AffiliateLinksModule` e `AnalyticsModule` passam a importar `ApiKeysModule`. No controller de produtos, `random`
continua declarado antes de `:id`, senão `:id` captura `random`.

`userId` vem sempre de `request.apiKeyUserId`. Os parâmetros usam `@Query('x')` individual (padrão de
`ProductsController.findAll`), e não um DTO: com `forbidNonWhitelisted`, um DTO responderia 400 a um `userId`
espúrio, enquanto a spec exige ignorá-lo.

Alternativa descartada: reaproveitar as rotas JWT (`/analytics/*`, `/affiliate-links`). Exigiria aceitar chave de API
em rotas que hoje são só de sessão, misturando dois modelos de autenticação no mesmo handler.

### 3. Detalhe de produto enxuto em vez de reutilizar `findOne`

`findOne(id)` sem ip/user-agent já evitaria o log de visualização, mas devolveria todos os feedbacks com curtidas,
sem limite, o que estoura o contexto do assistente. Um método com `select` explícito (id, nome, descrição, preço,
imagem, categoria, contadores, status `APPROVED`) resolve as duas coisas. Os feedbacks de terceiros também não
precisam sair pela API de integração.

### 4. Ferramentas MCP (7), todas `readOnlyHint`

`list_products`, `get_product`, `list_affiliate_links`, `get_metrics_overview`, `get_clicks_by_marketplace`,
`get_top_products`, `get_link_performance`. Nomes em snake_case, descrições em português. Entradas validadas com
zod antes de qualquer requisição: `get_product` exige uuid (o `id` do Prisma é `uuid()`), `limit` de lista tem
máximo, `page` mínimo 1.

Truncamento fica no MCP: os endpoints de links e métricas devolvem a lista inteira (os services já são assim), e a
ferramenta corta em N itens (padrão 25, máximo 100) e devolve `{ items, total, truncated }`. É um atalho consciente:
`shortcut: lista inteira trafega entre API e MCP, paginar o endpoint quando um dono tiver milhares de links`.

### 5. Estrutura do pacote: handlers puros + cliente HTTP injetável

```
packages/mcp/
  src/config.ts      # zod: AFFILIATE_API_KEY, AFFILIATE_API_URL; falha cedo
  src/api-client.ts  # fetch + header X-API-Key + timeout + mapeamento 401/403/404/429/rede -> erro PT-BR
  src/tools.ts       # definição das 7 ferramentas; cada handler recebe o client
  src/server.ts      # McpServer + registro das ferramentas
  src/index.ts       # lê config, conecta StdioServerTransport; logs só em stderr
```

Testes de `api-client` e dos handlers usam um `fetch` falso, sem subir a SDK nem a rede. Só um teste de fumaça
sobe o servidor e lista as ferramentas.

### 6. Configuração por variáveis de ambiente, sem valor padrão de URL

`AFFILIATE_API_KEY` e `AFFILIATE_API_URL` (ex.: `https://<host>/api/v1`), ambas obrigatórias. Sem argumento de linha
de comando (apareceria na lista de processos) e sem padrão para a URL (o servidor de produção não é conhecido
pelo repositório; em dev o desenvolvedor usa `http://127.0.0.1:3001/api/v1`, nunca `localhost`, que no Windows pode
resolver para `::1`). A regra do repositório sobre declarar env no `env.schema.ts` vale para o backend; o MCP tem
o próprio esquema zod porque é um processo separado.

### 7. Build e módulo

`packages/mcp` em CommonJS com TypeScript e Jest/ts-jest, igual ao backend. Como o SDK usa `exports` com curinga,
o `tsconfig` do pacote precisa de `module`/`moduleResolution` `node16` (a resolução `node` clássica do tsconfig do
backend não enxergaria `@modelcontextprotocol/sdk/server/mcp.js`). Scripts `build`, `test`, `type-check`, `dev` e
`clean` para o Nx (`run-many`) pegá-lo sem mudança em `nx.json`. Binário `affiliate-mcp` em `dist/index.js`.

### 8. Ajustes decididos durante a implementação

A implementação expôs quatro comportamentos existentes que conflitavam com a spec ou com privacidade:

- **`suggestedByUserId` na listagem pública:** `findAll` devolve o id interno de quem sugeriu o produto. O controller
  público remove o campo antes de responder; a rota JWT `/products` não muda.
- **Cliques por marketplace:** `getUserClicksByMarketplace` agrupava por link, repetindo o marketplace. Passa a agrupar
  por marketplace (soma de cliques, ordem decrescente), mantendo o formato `[{ marketplace, clickCount }]`; corrige
  também o painel.
- **Limite por minuto também por IP:** o `ThrottlerGuard` global aplica o limite `api-key` por IP nessas rotas, além do
  `ApiKeyThrottlerGuard` por chave. Isso já vale para toda a `public-api/`; mudar o throttling global fica fora desta
  change. A spec e a documentação descrevem os dois limites.
- **Auditoria de recusas:** 403 (plano, assinatura, cota) e 429 eram lançados em guards antes do
  `ApiKeyAuditInterceptor` e não iam para o log da chave. Com a chave já identificada, essas recusas passam a ser
  registradas pelo mesmo caminho de escrita do interceptor; 401 continua sem registro (não há chave identificada).

## Risks / Trade-offs

- **Chave sem escopos** → uma chave vazada passa a ler links e métricas do dono (antes, um produto aleatório). A API
  é só leitura, a chave é revogável e pode expirar, e o uso fica auditado por chave. Escopos por chave entram na change
  que adicionar escrita; esta change não deve ser estendida com escrita antes disso.
- **Cota mensal consumida por um agente em loop** → cada chamada conta; limite de 60 req/min por chave existe, e o
  MCP não faz retry automático em 429, devolvendo o erro ao assistente.
- **Custo por requisição do `ApiKeyGuard`** (um `update` de `lastUsedAt`/`requestsCount` + um `count` do mês por
  chamada) → aceitável sob 60 req/min; revisitar se o MCP elevar muito o volume.
- **Listas sem paginação no backend** → truncamento no MCP evita estourar o contexto, mas o backend ainda carrega a
  lista inteira do dono por chamada. Registrado como atalho com condição de revisão.
- **Dependência nova (`@modelcontextprotocol/sdk`)** → o `yarn.lock` é ignorado pelo git neste repositório, então a
  versão é fixada exata (`1.32.2`) no `package.json` do pacote. A API usada (`McpServer.registerTool` com
  `inputSchema`/`annotations`, `StdioServerTransport`, `InMemoryTransport` nos testes) foi conferida pelo `type-check`
  e pelo teste de fumaça contra a versão instalada.
- **Chave em arquivo de configuração do cliente MCP** → fica em texto no JSON do Claude Desktop/Code do usuário.
  A documentação deve dizer isso e orientar a criar uma chave dedicada, com expiração.
