# API pública (leitura por chave de API)

Rotas `GET` sob `/api/v1/public-api/` autenticadas por chave de API, para integrações externas e para o servidor MCP
(`packages/mcp`, ver [`../packages/mcp/README.md`](../packages/mcp/README.md)). **Somente leitura**: nenhuma rota
cria, altera ou remove dados de negócio; o único registro gerado é o log de uso da chave.

Contrato de requisitos: `openspec/changes/add-affiliate-mcp-server/specs/affiliate-public-api/spec.md`.

## Chave de API

- Criar e revogar: pelo painel, ou com a sessão logada em `POST /api/v1/api-keys` (corpo `{ "name": "...",
  "expiresAt": "<ISO 8601, opcional>" }`) e `DELETE /api/v1/api-keys/:id`. A chave completa aparece **uma única vez**,
  na resposta de criação; só o hash fica guardado.
- Enviar sempre no header `X-API-Key`. Chave em query string (`api_key`, `apiKey`) é recusada com 401.
- O plano da conta precisa incluir acesso à API (`apiEnabled`) e a assinatura precisa estar ativa.

## Rotas

| Rota | Retorna | Parâmetros |
|---|---|---|
| `GET /public-api/products` | Produtos aprovados do catálogo, com `meta` de paginação | `page` (≥ 1), `limit` (1 a 50, padrão 10), `category`, `search` |
| `GET /public-api/products/:id` | Detalhe enxuto de um produto aprovado (sem feedbacks, não conta visualização) | `id` em formato UUID |
| `GET /public-api/products/random` | Um produto aprovado aleatório | `category` |
| `GET /public-api/affiliate-links` | Links do dono da chave, com `shortUrl` rastreável | — |
| `GET /public-api/analytics/stats` | Totais de links, cliques e campanhas do dono | — |
| `GET /public-api/analytics/clicks-by-marketplace` | Cliques somados por marketplace, do maior ao menor | — |
| `GET /public-api/analytics/clicks-by-category` | Cliques humanos somados por categoria do produto (`categoryId`, `category`, `clickCount`), do maior ao menor; link sem produto fica de fora | — |
| `GET /public-api/analytics/top-products` | Os 10 produtos mais clicados (`productId`, `name`, `clickCount`), somados por produto | — |
| `GET /public-api/analytics/affiliate-links` | Cliques por link, do mais ao menos clicado | — |

Em `top-products`, produto apagado ou sem nome é omitido da lista (a resposta pode ter menos de 10 itens).

Links e métricas são sempre do dono da chave. Um `userId` enviado pelo cliente é ignorado. Valores inválidos de
`page`/`limit` caem no padrão ou são limitados ao máximo, em vez de gerar erro.

## Erros e limites

| Status | Quando |
|---|---|
| 401 | Header ausente, chave na query, chave inexistente, revogada ou expirada (mesma mensagem nos três últimos casos) |
| 403 | Plano sem API, assinatura inativa ou cota mensal esgotada |
| 400 | `id` de produto fora do formato UUID |
| 404 | Produto não aprovado ou inexistente; também qualquer método diferente de GET |
| 429 | Mais de 60 requisições por minuto. O limite vale **por chave e também por IP**: integrações atrás do mesmo IP dividem o teto |

Cada requisição conta na cota mensal do plano (`maxApiRequestsPerMonth`), que é **da conta**: todas as chaves somam. Depois que a chave é identificada, toda
requisição, atendida ou recusada (403, 429), fica registrada no log de uso da chave.

## Exemplos

```bash
export API_URL=http://127.0.0.1:3001/api/v1   # 127.0.0.1, não localhost, no Windows
export API_KEY=<sua-chave>

curl -H "X-API-Key: $API_KEY" "$API_URL/public-api/products?limit=5&search=fone"
curl -H "X-API-Key: $API_KEY" "$API_URL/public-api/affiliate-links"
curl -H "X-API-Key: $API_KEY" "$API_URL/public-api/analytics/stats"
```

Sem o header a resposta é 401:

```bash
curl -i "$API_URL/public-api/analytics/stats"
```
