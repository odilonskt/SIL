## Decisões

- **Só Shopee, só dados do usuário** (padrão do dono): menor superfície; outro marketplace devolve
  `supported:false` com a lista suportada. Sem scraping, sem SSRF novo (host fixo do provider).
- **Imagem e link de afiliado fora do modelo:** o modelo só vê `{id,title,price,discountPercent?,store}`; `imageUrl` e
  link vão só às fontes. Reduz vetor de injeção e custo. Sem `originalPrice` derivado (BR-CONT-001).
- **Fonte coletada pelo agente, não pelo modelo:** `toSources` na ferramenta; evento `sources` antes de `end`; o service
  persiste o mesmo conjunto. Alternativa descartada: pedir ao modelo para citar (forjável).
- **Peso de custo maior** para a busca (chamada externa); tetos por execução existentes (BR-CHAT-009) seguem valendo.
- **Teto de chamadas externas por execução:** `costWeight` só é logado, então passos x chamadas por passo permitiria 18 buscas Shopee
  com a credencial do usuário. Ferramenta com `external: true` (`pesquisar_produto`) conta; teto 3 por execução, constante técnica
  (`CHAT_MAX_EXTERNAL_TOOL_CALLS_PER_RUN`, sem env: baixar por env não compensa a variável nova). Acima dele a chamada vira
  observação de erro `limite_buscas` (sem chamar o serviço), não aborta a execução. `tendencias_mercado` (banco) não conta.
- **Texto de terceiro:** o filtro de invisíveis usa a flag `u` e cobre também caracteres de tag (U+E0000-E007F), seletores de
  variação (U+FE00-FE0F, U+E0100-E01EF) e U+061C, além de zero-width, bidi, BOM e soft hyphen.
- **Ordem de migração:** guard + service (marketplace) -> ferramentas -> contrato/evento -> agente/persistência -> fiação do módulo.
