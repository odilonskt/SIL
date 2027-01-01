# Servidor MCP do afiliado

Servidor MCP local (transporte stdio) que deixa o seu assistente de IA (Claude Desktop, Claude Code ou outro
cliente MCP) consultar o catálogo de produtos, os seus links de afiliado e as suas métricas, usando a sua chave de
API. Por padrão ele **só lê**. Com uma chave que permita, ele também **cria rascunhos** (você aprova no painel) ou
**publica sem aprovação** (não dá para desfazer).

## Ferramentas

| Ferramenta | O que faz |
|---|---|
| `list_products` | Lista produtos aprovados do catálogo (página, categoria, busca) |
| `get_product` | Detalhe de um produto aprovado pelo id |
| `list_affiliate_links` | Seus links de afiliado com a URL curta |
| `get_metrics_overview` | Totais: links, cliques, campanhas |
| `get_clicks_by_marketplace` | Cliques por marketplace |
| `get_top_products` | Produtos mais clicados nos seus links |
| `get_link_performance` | Cliques por link, do mais ao menos clicado |
| `list_channels` | Canais para onde dá para divulgar |
| `create_post_draft` | Cria um rascunho para aprovar no painel |
| `publish_post` | Publica na hora, sem aprovação |

As listas devolvem no máximo 25 itens por padrão (até 100 com `limit`) e informam `total` e `truncated`.

## 1. Gere uma chave dedicada

No painel, em **Configurações → Chaves de API**, crie uma chave só para o MCP (ex.: "MCP Claude"). Ela aparece uma
única vez. Seu plano precisa incluir acesso à API.

O painel ainda não permite definir expiração. A API aceita `expiresAt` em `POST /api/v1/api-keys` (sessão logada);
enquanto o painel não expõe isso, revogue a chave quando parar de usar o MCP.

- Cada chamada de ferramenta conta na cota mensal de requisições do plano e no limite por minuto da chave: 60 em
  cada consulta e 10 em `create_post_draft`, `publish_post` e `list_channels`. O servidor não repete chamadas automaticamente.
- Se a chave vazar, revogue-a no painel: as ferramentas passam a responder pedindo uma nova chave.

## 2. Compile o servidor

Na raiz do repositório:

```bash
yarn install
yarn --cwd packages/mcp build
```

O executável fica em `packages/mcp/dist/index.js`.

## 3. Registre no cliente MCP

O servidor lê duas variáveis de ambiente, ambas obrigatórias. Ele não aceita a chave por argumento de linha de
comando, porque ela apareceria na lista de processos.

| Variável | Exemplo |
|---|---|
| `AFFILIATE_API_KEY` | a chave gerada no passo 1 |
| `AFFILIATE_API_URL` | `https://<seu-servidor>/api/v1` (em desenvolvimento: `http://127.0.0.1:3001/api/v1`) |

Em desenvolvimento use `127.0.0.1`, não `localhost`: no Windows `localhost` pode resolver para IPv6 e a conexão falha.

**Claude Code:**

```bash
read -rs AFFILIATE_API_KEY   # cole a chave e tecle Enter: ela não aparece nem fica no histórico
claude mcp add affiliate \
  --env AFFILIATE_API_KEY="$AFFILIATE_API_KEY" \
  --env AFFILIATE_API_URL=http://127.0.0.1:3001/api/v1 \
  -- node /caminho/absoluto/para/packages/mcp/dist/index.js
```

**Claude Desktop** (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "affiliate": {
      "command": "node",
      "args": ["C:\\caminho\\absoluto\\para\\packages\\mcp\\dist\\index.js"],
      "env": {
        "AFFILIATE_API_KEY": "<sua-chave>",
        "AFFILIATE_API_URL": "http://127.0.0.1:3001/api/v1"
      }
    }
  }
}
```

> A chave fica em texto puro nesse arquivo de configuração do cliente. Por isso use uma chave dedicada e revogue-a
> se o arquivo for compartilhado ou o computador trocar de mãos.

Se faltar alguma variável ou a URL for inválida, o servidor encerra na hora com a mensagem em stderr (visível nos
logs do cliente MCP).

## Limitações da v1

- Não cria links de afiliado. Os posts aceitam só o link de afiliado escolhido, sem imagem.
- Links e métricas vêm completos da API e são cortados no servidor MCP. Contas com milhares de links trafegam a
  lista inteira a cada chamada.

## Desenvolvimento

```bash
yarn --cwd packages/mcp test
yarn --cwd packages/mcp type-check
```

Neste repositório o `node_modules` é instalado pelo Windows: rode esses comandos no Windows (veja
`docs/DEVELOPMENT.md`).
