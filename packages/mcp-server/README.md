# MCP server (somente leitura)

Servidor [MCP](https://modelcontextprotocol.io) via stdio que expõe produtos e métricas de divulgação para o
Claude Code (ou outro cliente MCP). É um cliente HTTP fino da API pública do backend (`public-api/*`):
autenticação, plano, throttling e auditoria continuam sendo aplicados pelo servidor. Nunca acessa o banco.

## Configuração

1. Crie uma API key na conta (endpoints `api-keys` do backend). O plano precisa ter `apiEnabled`.
2. Defina as variáveis de ambiente:

| Variável | Exemplo | Obrigatória |
|---|---|---|
| `PROMO_API_URL` | `http://localhost:3001` | sim (http/https) |
| `PROMO_API_KEY` | chave criada no passo 1 | sim |

A chave só é enviada no header `X-API-Key` e nunca aparece em logs ou mensagens de erro.

3. Compile: `yarn nx build mcp-server` (gera `packages/mcp-server/dist`).

## Exemplo de `.mcp.json`

```json
{
  "mcpServers": {
    "promo": {
      "command": "node",
      "args": ["packages/mcp-server/dist/index.js"],
      "env": {
        "PROMO_API_URL": "http://localhost:3001",
        "PROMO_API_KEY": "${PROMO_API_KEY}"
      }
    }
  }
}
```

Não coloque a chave em texto puro em arquivo versionado: use a expansão de variável de ambiente.

## Ferramentas (todas somente leitura)

| Ferramenta | Endpoint | O que retorna |
|---|---|---|
| `list_products` | `GET public-api/products` | Produtos aprovados (`page`, `limit` ≤ 50, `category`, `search`) |
| `get_random_product` | `GET public-api/products/random` | Um produto aprovado aleatório |
| `get_stats` | `GET public-api/metrics/stats` | Totais de links, cliques e campanhas do dono da chave |
| `get_top_products` | `GET public-api/metrics/top-products` | Produtos com mais cliques |
| `get_clicks_by_marketplace` | `GET public-api/metrics/clicks-by-marketplace` | Cliques por marketplace |

As métricas são sempre do dono da chave; o servidor não aceita `userId` do cliente.

## Limites

- Plano com `apiEnabled` e limite mensal da API (403 quando excedido).
- 60 requisições por minuto por chave (429 ao exceder).
- Não publica nem agenda posts: escrita fica fora do escopo desta versão.

## Desenvolvimento

```bash
yarn nx test mcp-server        # Jest
yarn nx type-check mcp-server
yarn nx build mcp-server
```
