# Chatbot de afiliados: contrato (BR-CHAT)

Contrato do chat, das ferramentas e das etapas do funil (v2 / Pós-MVP, épico #686, #854, back #878) e o núcleo do agente
(#909). O contrato não chama LLM; o núcleo chama o Gemini só com ferramentas falsas nos testes (zero ferramentas reais, sem
rota nem persistência). Changes: `openspec/changes/add-chatbot-contract/`, `openspec/changes/add-chatbot-agent-core/`.

Código: `modules/chatbot/contract/` (contrato), `modules/chatbot/agent/` (loop, portas, prompt, limites), `modules/chatbot/tools/`
(tipo e registry; sem ferramenta real até #856/#858) e `modules/shared/ai/gemini.client.ts` (cliente Gemini compartilhado com a copy).
Sem endpoint até #855 (`ChatbotModule` fora do `AppModule`). Conteúdo e IA: [CONTENT.md](CONTENT.md).

## Regras

| ID | Regra | Status |
|---|---|---|
| BR-CHAT-001 | Mensagem tem `role` (usuário ou assistente), `text` com limite técnico de tamanho, `sources` e `createdAt`; o cliente envia só `text` e `conversationId`. | parcial |
| BR-CHAT-002 | Só ferramentas da allowlist, cada uma com schema estrito; desconhecida ou parâmetro fora do schema é recusado (observação de erro ao modelo, handler não roda). O registry só expõe ao modelo ferramentas com implementação. | implementada |
| BR-CHAT-003 | `userId` vem só da sessão, nunca do cliente nem do modelo; nenhum parâmetro de ferramenta o declara (o registry recusa `userId`, e-mail e segredo; `userId` nos params do modelo é recusado pela validação estrita). Toda query de ferramenta leva `where: { userId }`. | implementada |
| BR-CHAT-004 | Efeitos `read`, `propose`, `act`; `act` só chama `PendingActionStore.create` e devolve o `actionId`, sem executar o efeito; a confirmação e a persistência são do usuário (#886). | parcial |
| BR-CHAT-005 | Etapas do funil derivadas de dado existente (`AffiliateLink`, `AiGeneration`, `SalesPost`, `SalesPostTarget`, `AffiliateLinkClick`), sem tabela paralela; `arte_criada` sem fonte até #849. | parcial |
| BR-CHAT-006 | Eventos de stream fechados (trecho, ferramenta, ação proposta, fim, erro); erro sem stack; `end` sempre por último, inclusive em erro. O transporte SSE é do #855. | parcial |
| BR-CHAT-007 | O chat não promete venda nem comissão (herda BR-CONT-001): o prompt proíbe e a saída do modelo é filtrada antes de ir ao usuário. | parcial |
| BR-CHAT-009 | Tetos técnicos do agente por execução (passos, tempo, tokens, chamadas de ferramenta por passo, tamanho do resultado de ferramenta, mensagens de histórico), em `contract/chat-limits.ts` como máximos rígidos. `CHAT_MAX_STEPS` e `CHAT_RUN_TIMEOUT_MS` só podem baixar; `AI_COST_CEILING_CENTS`, quando definida, é lida uma vez no boot e comparada, a cada execução, ao custo estimado daquela execução do agente; a falha é fechada (`error` e depois `end`). Sem ela não há teto de custo, só o de tokens (decisão do dono: a variável não é obrigatória). A tabela de preço da estimativa é a do `gemini-3.5-flash-lite`: com outro modelo configurado a estimativa pode estar errada. O tempo total (`CHAT_RUN_TIMEOUT_MS`) vale para o conjunto das tentativas do modelo (com retentativa e backoff) e para a ferramenta `act`. Proteção de infra e de custo, sem valor comercial. | implementada |
| BR-CHAT-008 | Cota de chat e de ações por plano. **Aberta:** valor é decisão do dono, não definido. | aberta |

## Notas do núcleo do agente (#909)

- **Falha fechada:** teto estourado, bloqueio do provedor (`promptFeedback.blockReason`), `finishReason` diferente de `STOP`,
  resposta fora do formato ou texto acima do limite viram `error` e depois `end`; texto truncado nunca é publicado.
- **Custo:** a estimativa em centavos usa o preço Standard do `gemini-3.5-flash-lite` e um câmbio pessimista fixo
  (`agent/chat-run-limits.ts`); é estimativa para o teto, não cobrança. O teto de custo vale antes de cada chamada
  (entrada estimada mais saída máxima do passo): um valor muito baixo bloqueia qualquer execução.
- **Cota:** o padrão exige conta ativa e assinatura válida (`PlanAccessService`); cota por plano segue em BR-CHAT-008 (aberta).
  O uso por passo sai pela porta `ChatUsageRecorder`, sem escrita em `AiGeneration`.
- **Prompt:** `CHAT_SYSTEM_PROMPT_VERSION` vai no log de cada execução; só muda com eval (#904).
