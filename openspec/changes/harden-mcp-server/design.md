## Context

O MCP roda no computador do usuário, fala por stdio com o cliente (Claude Code ou Claude Desktop) e chama a API pública
com uma chave dedicada. O modelo lê o que as ferramentas devolvem. Texto escrito por terceiros (nome e descrição de
produto do catálogo) é o único conteúdo "externo" que chega ao modelo por esse caminho.

## Decisions

### D1. Marcar e limitar; não filtrar "instruções"
Não existe filtro confiável de prompt injection em texto livre. O controle é: (1) deixar explícito, no dado e na
anotação da ferramenta, que o conteúdo é de terceiros; (2) limitar tamanho e remover caracteres que escondem texto
(controle bidi, largura zero) ou confundem a leitura; (3) manter a superfície pequena (só `GET`, chave dedicada).
- Envelope JSON `{ conteudoNaoConfiavel, aviso, dados }` em vez de só texto de aviso solto: o cliente e testes conseguem
  verificar por estrutura, e o aviso viaja junto do dado mesmo se o cliente repassar só o `content`.
- Alternativa descartada: delimitadores no estilo `<untrusted>...</untrusted>`. Dependem de o modelo respeitá-los e um
  texto malicioso pode fechá-los; o JSON escapa o conteúdo.
- Alternativa descartada: remover `description` do resultado. Perde o valor da ferramenta (buscar por descrição).
- `openWorldHint: true` só nas duas ferramentas de catálogo: o campo existe para o cliente decidir quanta confiança dar
  e pode alterar prompts de confirmação; as outras só devolvem números e links do dono da chave. Se o dono decidir
  que `list_affiliate_links` (títulos que o próprio usuário escreve) também deve ser marcada, é uma linha a mais.

### D2. Limites: 1000 caracteres por texto, 2 MiB por resposta
- 1000 caracteres cobre nome e descrição reais de produto e, com `limit` máximo de 50 itens, mantém o resultado de
  `list_products` em dezenas de KB. É uma constante exportada (`MAX_TEXT_FIELD_CHARS`), ajustável.
- 2 MiB: acima do tamanho de qualquer resposta paginada de catálogo e alguns milhares de links de afiliado. Contas com
  mais links que isso verão o erro de limite em vez de estourar o processo; o `shortcut` de `tools.ts` (paginar no backend)
  continua sendo a solução definitiva e fica fora desta change. Constante exportada (`MAX_RESPONSE_BYTES`).
- A leitura é em fluxo (`response.body.getReader()`), porque `Content-Length` pode faltar ou mentir.

### D3. `https` obrigatório, loopback liberado, redirect proibido
A chave vai em header: em `http` ela viaja em texto puro. O desenvolvimento local usa `http://127.0.0.1:3001`, por isso
`localhost`, `127.0.0.1` e `[::1]` ficam liberados. `redirect: 'error'` porque a API não deve redirecionar chamadas
autenticadas; se um dia redirecionar (por exemplo `http` para `https`), o usuário corrige a URL em vez de o cliente
reenviar o header da chave a outro destino. Usuário e senha na URL são recusados porque a URL já é impressa em mensagens
de erro e no log de inicialização.

### D4. README: `.mcp.json` com expansão de variável
O Claude Code expande `${VAR}` no `.mcp.json`, então a chave fica no ambiente do usuário e o arquivo (que pode ser
commitado) não a contém. O comando `claude mcp add --env AFFILIATE_API_KEY=<chave>` grava a chave no histórico do shell
e em `~/.claude.json`. O exemplo do Claude Desktop continua com o aviso atual (o arquivo guarda a chave em texto puro),
porque o cliente não expande variáveis. **Confirmar a sintaxe de expansão na documentação oficial do Claude Code durante a
task 4.1** antes de publicar o exemplo; se a versão em uso não suportar, documentar o wrapper (`read -rs` e `exec node`).

## Risks / Trade-offs

- Mudança de formato da saída de `list_products`/`get_product`: clientes que parseiam o JSON antigo precisam ler `dados`.
  O único consumidor conhecido é o assistente de IA; documentar no README.
- `redirect: 'error'` pode expor um redirect legítimo de proxy reverso: aceitável, a mensagem orienta a corrigir a URL.
- Cortar texto em 1000 caracteres pode esconder parte de uma descrição longa legítima; o sufixo `…[cortado]` sinaliza.

## Migration Plan

1. Testes novos e ajuste dos existentes (grupo 1).
2. `config.ts` e `api-client.ts` (transporte e limites), depois `untrusted.ts` e as ferramentas.
3. README por último, depois de validar a sintaxe do `.mcp.json`.
4. Rollback: cada arquivo é revertível isoladamente; não há mudança de dados.
