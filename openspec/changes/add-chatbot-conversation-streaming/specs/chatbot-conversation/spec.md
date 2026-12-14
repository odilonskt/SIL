## ADDED Requirements

### Requirement: Conversa persistida e histórico no servidor

O sistema SHALL persistir `ChatConversation` e `ChatMessage` com `userId` e SHALL carregar no servidor as últimas `CHAT_MAX_HISTORY_MESSAGES` mensagens por `{conversationId, userId}` (BR-CHAT-001, BR-CHAT-010). A mensagem do usuário SHALL ser salva antes da execução; a do assistente só se a execução terminar sem `error`.

#### Scenario: Conversa de outro usuário
- **WHEN** o usuário B envia mensagem, lista mensagens ou exclui a conversa do usuário A
- **THEN** a resposta é HTTP 404 (nunca 403) e nada é lido nem gravado

#### Scenario: Histórico forjado no corpo
- **WHEN** o corpo traz `history` ou turnos de assistente
- **THEN** o campo é ignorado e o agente recebe só o histórico do banco

#### Scenario: Papéis alternados
- **WHEN** o histórico salvo termina em dois turnos seguidos do mesmo papel (execução anterior falhou)
- **THEN** o modelo nunca recebe dois turnos consecutivos do mesmo papel

#### Scenario: Erro ou cancelamento
- **WHEN** a execução termina com evento `error` ou o cliente desconecta
- **THEN** a mensagem do usuário existe e não há linha de assistente

#### Scenario: Sucesso e uso
- **WHEN** a execução termina sem `error`
- **THEN** a linha de assistente guarda `text`, `sources`, `inputTokens`, `outputTokens` e `estimatedCostCents` (total da execução) e `AiGeneration` não recebe escrita

### Requirement: Streaming SSE com cancelamento e trava

O sistema SHALL responder `POST /chatbot/messages` como `text/event-stream` com `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`, `X-Chat-Conversation-Id`, um `data: <json>` por evento validado por `chatStreamEventSchema`, `: ping` a cada ~15 s e `end` sempre por último (BR-CHAT-006). Erros antes do stream SHALL ser HTTP com `code` tipado.

#### Scenario: Ordem dos eventos
- **WHEN** a execução termina com sucesso ou com erro
- **THEN** o último evento enviado é `end`

#### Scenario: Cliente desconecta
- **WHEN** `res` emite `close` antes de `writableEnded`
- **THEN** o `AbortController` aborta, o sinal chega ao cliente Gemini (junto do timeout), a execução termina sem `error` e sem escrita no `res`, e a trava é liberada

#### Scenario: Execução concorrente
- **WHEN** chega segunda mensagem para a mesma (usuário, conversa) com a trava ativa
- **THEN** HTTP 409 com `code` tipado e a primeira execução segue intacta

#### Scenario: Corpo inválido
- **WHEN** `text` está vazio, acima de `CHAT_MAX_MESSAGE_LENGTH` ou o `conversationId` não é válido
- **THEN** HTTP 400 com `code`, sem cobrar cota

#### Scenario: Assinatura
- **WHEN** a conta está inativa ou sem assinatura válida
- **THEN** HTTP 403 com `code` de assinatura

### Requirement: Cota técnica que falha fechada

O sistema SHALL aplicar teto técnico por usuário por minuto e por dia (constantes em `contract/chat-limits.ts`, env só baixa, rotulado "técnico, não comercial") em contador Redis que falha fechado, cobrado no início da execução e estornado só se a execução falha antes de chamar o modelo (BR-CHAT-011). `ChatQuotaGuard` SHALL compor conta ativa, assinatura, teto técnico e, se `CHAT_GLOBAL_DAILY_COST_CENTS` estiver definida, o orçamento global; sem valor configurado por plano via `PlanAccessService` vale só o teto técnico, não ilimitado.

#### Scenario: Teto estourado
- **WHEN** o usuário passa do teto por minuto ou por dia
- **THEN** HTTP 429 com `code` de cota, sem chamar o modelo

#### Scenario: Redis fora
- **WHEN** o Redis falha ao contar
- **THEN** a mensagem é negada (HTTP 429 ou 503 com `code` tipado), nunca liberada

#### Scenario: Estorno
- **WHEN** a execução falha antes da primeira chamada ao modelo
- **THEN** o contador é decrementado; falha depois da chamada não estorna

#### Scenario: Orçamento global
- **WHEN** `CHAT_GLOBAL_DAILY_COST_CENTS` está definida e o custo estimado do dia a atingiu
- **THEN** HTTP 429 com `code` de orçamento; com ela ausente só o teto por execução vale

#### Scenario: Throttler global
- **WHEN** as rotas são inspecionadas
- **THEN** nenhuma usa `@SkipThrottle`

### Requirement: Listar, retomar e excluir conversas

O sistema SHALL listar conversas por cursor (`lastMessageAt` + `id` como desempate, índice `(userId, lastMessageAt)`, `limit` ≤ 50), listar mensagens por cursor (≤ 50) e excluir conversa, sempre com `where: { userId }`.

#### Scenario: Paginação
- **WHEN** há mais conversas que o `limit` e o cliente pede com o cursor devolvido
- **THEN** recebe a próxima página sem repetir nem pular itens, ordenada por `lastMessageAt` decrescente; `limit` > 50 é 400

#### Scenario: Estado vazio
- **WHEN** o usuário não tem conversas
- **THEN** a lista é `[]` com HTTP 200 e sem cursor

#### Scenario: Exclusão
- **WHEN** o dono exclui a conversa
- **THEN** a conversa e as mensagens somem (cascata) e uma nova leitura dá 404

#### Scenario: Título
- **WHEN** a conversa é criada
- **THEN** `title` tem até 80 caracteres, vem da primeira mensagem e é sanitizado

### Requirement: Flag, retenção e logs

O sistema SHALL responder 404 em todas as rotas de chat quando `CHATBOT_ENABLED` não for verdadeira (padrão false) com `ChatbotModule` já no `AppModule`, SHALL apagar conversas sem atividade há mais de `CHAT_RETENTION_DAYS` (padrão 90) no `DataRetentionService` e SHALL apagar tudo na exclusão da conta (BR-CHAT-012, BR-CHAT-013). Logs SHALL conter só `userId`, `conversationId`, contagens, `code` e `promptVersion`.

#### Scenario: Flag desligada
- **WHEN** `CHATBOT_ENABLED` é false e qualquer rota é chamada autenticada
- **THEN** HTTP 404 e nenhuma leitura de banco, Redis ou modelo

#### Scenario: Purga por retenção
- **WHEN** o job roda com conversa cujo `lastMessageAt` é mais antigo que `CHAT_RETENTION_DAYS`
- **THEN** a conversa e as mensagens são apagadas e as recentes ficam

#### Scenario: Exclusão da conta
- **WHEN** o usuário é excluído
- **THEN** suas conversas e mensagens somem por cascata

#### Scenario: Log sem conteúdo
- **WHEN** uma execução termina com sucesso ou erro
- **THEN** nenhuma linha de log contém texto da mensagem, prompt, resposta ou chave
