## Decisões

- **Cliente Gemini compartilhado** em vez de duplicar `fetch` no chat: um ponto de timeout/retry/uso. Risco: regressão em copy. Mitigação: o spec existente de `ai-content` fica verde sem alteração e retry vem desligado por padrão.
- **Tetos no código, env só baixa**: evita que configuração errada abra custo. Valores numéricos dos tetos são técnicos (proteção de infra), não comerciais; cota por plano continua do dono.
- **Portas em vez de tabela**: `PendingActionStore`, `ChatUsageRecorder`, `ChatQuotaGuard` deixam #886/#855 plugarem persistência sem migração aqui.
- **Teto de custo opcional e do tamanho que é**: `AI_COST_CEILING_CENTS` é lida **uma vez no boot** (`resolveChatRunLimits` no provider do módulo), não a cada execução; o valor é comparado ao custo estimado de cada execução. Sem ela (não é obrigatória, decisão do dono) só vale o teto de tokens. A tabela de preço é a do `gemini-3.5-flash-lite`; com outro `GEMINI_CONTENT_MODEL` a estimativa pode estar errada.
- **Prazo total por passo**: `GeminiRequest.totalTimeoutMs` limita todas as tentativas e o backoff juntos ao tempo que resta da execução (antes cada tentativa tinha o próprio `AbortSignal.timeout` e um passo podia chegar a ~2x o que restava). A geração de copy não informa o campo e segue sem retentativa. `pendingActions.create` usa o mesmo `withDeadline` da leitura.
- **Falha fechada**: cap excedido, resposta do modelo inválida ou custo acima do teto encerram com `error` e depois `end`.
- Ordem: cliente Gemini + spec de regressão; registry e loop; limites/env; módulo; docs de BR.

## Adiado para #855

- `AbortSignal` em `ChatRunInput` para cancelar a execução quando o cliente desconecta.
- `history` deve ser carregado no servidor, escopado por `userId`, nunca vindo do corpo da requisição (turnos do assistente seriam forjáveis).
