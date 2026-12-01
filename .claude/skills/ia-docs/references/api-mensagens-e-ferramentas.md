# Messages API, modelos, thinking, stop_reason, streaming, tool use (lido em 2026-11-30)

`D` = https://platform.claude.com/docs/en . `docs.claude.com/en/...` responde 301/302 para `platform.claude.com`.

## Modelos e IDs (D/about-claude/models/overview, D/models/haiku-5-5/overview)
- API atual lista: `claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`. Cada ID é um snapshot fixo.
- Haiku 5.5: "latest", lançado 2026-10-07, contexto 1M tokens, saída máxima 128K (síncrona), baixa não antes de 2027-10-07.
  Indicado para classificação, extração e roteamento. Priority Tier não é suportado nele.
- Anteriores ainda listados: `claude-haiku-4-5` / `claude-haiku-4-5-20251001`, `claude-sonnet-4-6`, entre outros. Modelos
  aposentados aparecem em D/about-claude/model-deprecations (não lida).
- O tipo `Model` do SDK 0.137.0 (`node_modules/@anthropic-ai/sdk/resources/messages/messages.d.ts`) inclui `claude-haiku-5-5`
  e `claude-sonnet-5-5` e aceita qualquer string.

## Parâmetros (D/api/messages, D/models/haiku-5-5/migration-guide)
- Obrigatórios: `model`, `max_tokens`, `messages`. `max_tokens` é o teto de tokens gerados; o modelo pode parar antes.
  Até 100.000 mensagens por requisição; turnos seguidos do mesmo papel são fundidos.
- `system` é parâmetro de topo. `stop_sequences` faz `stop_reason: "stop_sequence"`.
- Haiku 5.5: omita `temperature`, `top_p`, `top_k`. Prefill (última mensagem de assistente) dá 400, mesmo sem thinking.
- Thinking no Haiku 5.5: adaptativo e ligado quando `thinking` não é enviado; `enabled` com `budget_tokens` e `between_tools`
  dão 400; `{type:"disabled"}` desliga com effort até `high` (padrão `medium`). Resposta pode começar com bloco `thinking`.
  Thinking conta em `max_tokens`. Fonte: D/build-with-claude/thinking (tabela por modelo) e migration-guide.
- Bloco `thinking` vem por padrão com campo vazio e só `signature`; `display: "summarized"` devolve o resumo.
- `output_config.effort` (low, medium, high, xhigh, max) controla a profundidade; existe no tipo do SDK 0.137.

## stop_reason (D/build-with-claude/handling-stop-reasons)
| Valor | Significa | O que fazer |
|---|---|---|
| end_turn | terminou | usar |
| max_tokens | bateu o teto | aumentar ou continuar; tratar como truncado |
| stop_sequence | achou stop sequence | ler `stop_sequence` |
| tool_use | quer chamar ferramenta | executar e devolver `tool_result` |
| pause_turn | laço de server tool atingiu limite (10) | reenviar o conteúdo |
| refusal | classificador de segurança recusou, HTTP 200 | ler `stop_details`; Haiku 5.5 sem fallback no servidor |
| model_context_window_exceeded | encheu o contexto | tratar como truncado |
O 0.137.0 tipa os 7 valores. Resposta vazia com `end_turn` (2 a 3 tokens) acontece ao colocar texto logo após `tool_result`;
não reenvie sem mudar nada.

## Streaming (D/build-with-claude/streaming, D/cli-sdks-libraries/sdks/typescript)
- `stream: true` ou `client.messages.stream(...)` (helper com `.on("text")` e `.finalMessage()`). Eventos: `message_start`,
  blocos, `message_delta` (uso cumulativo), `message_stop`, `ping`. Erro pode vir no meio, depois do 200 (`event: error`).
- Pedidos longos: use streaming; o SDK recusa requisição sem stream que deva passar de ~10 minutos.

## Tool use (D/agents-and-tools/tool-use/overview)
- Ferramenta cliente roda no seu código: o modelo devolve `tool_use`, você executa e responde com `tool_result`. Ferramenta de
  servidor roda na Anthropic. `tool_choice`: `auto` (padrão), `any`, ferramenta nomeada, `none`; `strict: true` força o schema.
- Quem decide executar é o seu código. Ferramentas adicionam tokens (Haiku 5.5: 286 com `auto`/`none`, 406 com `any`/`tool`).
- Haiku 5.5 aceita `tool_choice` forçado, mas a resposta começa direto na chamada, sem thinking.
- SDK 0.137: `client.beta.messages.toolRunner()` e `betaZodTool` existem na doc do SDK; não conferido no 0.137.

## Contar tokens (D/build-with-claude/token-counting)
`client.messages.countTokens({model, system, messages, tools})`. Estimativa, grátis, limite próprio (5.000 RPM no Start), não
usa cache. Reconte com o ID do modelo de destino: tokenizer do 4.7 em diante gera ~30% mais tokens.

## Não verificado
- D/api/messages foi lida só até 100 mil caracteres: seção de resposta e lista completa de `content` não conferidas.
- Comportamento do `toolRunner` no 0.137 (só a doc do SDK atual).
- Corpo da página D/about-claude/model-deprecations (datas de retirada do Haiku 4.5).
