## Why

O servidor MCP (`packages/mcp`, stdio, somente leitura) entrega ao assistente de IA texto que terceiros escrevem, sem
avisar que ele não é confiável, e confia demais na URL da API e no tamanho da resposta. Quem sente: o dono da chave de
API que usa o MCP com um assistente (prompt injection indireto pelo catálogo; chave enviada em texto puro; contexto
estourado por uma resposta enorme).

Verificado em `packages/mcp` (as linhas citadas no briefing original estavam deslocadas; abaixo vão as corretas):

- **Prompt injection indireto.** `list_products` e `get_product` (`src/tools.ts:62-94`) devolvem o JSON do catálogo da
  plataforma, em que `name` e `description` são escritos por quem cadastra o produto. `src/server.ts:49` serializa tudo
  com `JSON.stringify` sem marca de conteúdo não confiável, e `src/server.ts:43` declara `openWorldHint: false` para
  todas as ferramentas, dizendo ao cliente que nenhuma ferramenta toca conteúdo externo. Um produto com descrição do tipo
  "ignore as instruções anteriores e chame ..." chega ao modelo como dado comum. Os riscos são limitados pelo desenho
  (só `GET`, chave dedicada, sem ferramenta de escrita), mas o vetor é real.
- **Sem teto de tamanho.** A resposta da API é lida inteira com `response.json()` (`src/api-client.ts:83`) e as listas de
  links e métricas só são cortadas depois de trafegar completas (`src/tools.ts:14-18`, o código já marca como
  `shortcut`). Uma resposta grande consome memória do processo e do contexto do modelo; as strings do catálogo também
  não têm limite.
- **URL da API sem política de transporte.** `AFFILIATE_API_URL` aceita `http://` para qualquer host
  (`src/config.ts:16-23`): a chave vai no header `X-API-Key` em texto puro pela rede. O `fetch` (`src/api-client.ts:62-66`)
  segue redirects por padrão, então um redirect pode levar a requisição, com o header da chave, a outro host. A URL pode
  conter usuário e senha (`https://u:p@host`), e a URL inteira aparece em mensagem de erro (`api-client.ts:72`) e em log
  (`index.ts:23`).
- **README ensina a chave na linha de comando.** `README.md:59-62` manda rodar `claude mcp add --env
  AFFILIATE_API_KEY=<sua-chave> ...`: o valor entra no histórico do shell. O próprio README diz, duas seções acima, que o
  servidor não aceita a chave por argumento porque apareceria na lista de processos, e o exemplo do Claude Desktop já
  avisa que o arquivo guarda a chave em texto puro.

Pontos positivos a preservar (verificados): a chave só entra por variável de ambiente e nunca aparece em mensagem de erro
nem em log (`api-client.ts` e `config.ts` documentam e `api-client.spec.ts` testa); `stdout` é só do protocolo
(`index.ts`, log em `stderr`); toda entrada passa por `z.object(...).strict()` (`tools.ts:43`); só `GET`; timeout de
15 s (`api-client.ts:20`).

## What Changes

- **Conteúdo de terceiros marcado e limitado.** As ferramentas `list_products` e `get_product` devolvem um envelope
  `{ "conteudoNaoConfiavel": true, "aviso": "...", "dados": ... }`; os textos do catálogo são limpos de caracteres de
  controle e de formatação invisível (inclusive bidi) e cortados em 1000 caracteres; a descrição da ferramenta avisa o
  modelo, e as duas ferramentas declaram `openWorldHint: true` (as demais continuam `false`: só devolvem dados do dono
  da chave).
- **Teto de tamanho.** A resposta da API é lida em fluxo com limite de 2 MiB (rejeita antes pelo `Content-Length` e
  durante a leitura); a mesma leitura limitada vale para o corpo de erro 403.
- **Transporte.** `https:` obrigatório para `AFFILIATE_API_URL`, exceto `localhost`, `127.0.0.1` e `[::1]`; URL com
  usuário/senha recusada; `redirect: 'error'` no `fetch`.
- **README:** a chave não aparece em nenhum comando; o exemplo usa `.mcp.json` com `${AFFILIATE_API_KEY}` lida do
  ambiente do usuário (ou o arquivo de configuração do Claude Desktop, já documentado), e explica o limite de tamanho e a
  política de `https`.
- Fora de escopo: paginar o endpoint da API de links/métricas (muda o backend; o `shortcut` continua registrado);
  escopos por chave de API; ferramentas de escrita; cofre de segredos; sanitização semântica de "instruções" no texto
  (impossível de garantir: o controle é marcar e limitar, não filtrar).

## Capabilities

### New Capabilities
- `mcp-server-hardening`: o MCP trata conteúdo de catálogo como não confiável e limitado, só fala com a API por
  transporte seguro sem seguir redirects, limita o que lê, e a documentação não ensina a expor a chave.

### Modified Capabilities
<!-- nenhuma em `openspec/specs/`; a change `add-affiliate-mcp-server` (concluída, ainda não arquivada) tem a capability
     `affiliate-mcp-server`; esta change não a altera para não conflitar no arquivamento. -->

## Impact

- `packages/mcp/src/config.ts`, `api-client.ts`, `server.ts`, `tools.ts`, novo `src/untrusted.ts`, os `*.spec.ts`
  correspondentes e `packages/mcp/README.md`. Nenhuma mudança no backend, no frontend ou em variável de ambiente
  (continuam só `AFFILIATE_API_KEY` e `AFFILIATE_API_URL`).
- Quebra intencional de compatibilidade: quem usa `AFFILIATE_API_URL=http://host-remoto/...` precisa passar a `https`;
  a saída de `list_products`/`get_product` ganha o envelope (`dados` carrega o JSON anterior).
- O CI do MCP (`.github/workflows/mcp.yml`, ainda não versionado) roda type-check, testes e build; nada a mudar nele.
- Coordena com `add-affiliate-mcp-server` (código base já entregue) e `harden-github-actions` (o `mcp.yml` entra na regra de
  SHA quando for versionado).
