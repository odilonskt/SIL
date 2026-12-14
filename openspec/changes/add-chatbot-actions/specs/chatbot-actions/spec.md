## ADDED Requirements

### Requirement: Ação pendente durável e proposta sem efeito

O sistema SHALL implementar `PendingActionStore` gravando `ChatPendingAction {id, userId, conversationId?, tool, params, status, expiresAt, confirmedAt?, undoneAt?, result?, errorCode?, createdAt}` com `status` em PENDING, CONFIRMING, CONFIRMED, CANCELED, EXPIRED, UNDONE ou FAILED, TTL de 30 min e `userId` só da sessão (BR-CHAT-004, BR-CHAT-016). `agendar_post` SHALL só criar a linha e emitir `proposed_action` (evento inalterado); SHALL validar na proposta que o post existe, é do usuário e está em DRAFT e que `scheduledAt` está entre 1 min e 30 dias à frente (helper compartilhado com o composer).

#### Scenario: Sem confirmação nada publica
- **WHEN** o modelo chama `agendar_post {postId, scheduledAt}` de um rascunho do usuário A e ninguém confirma
- **THEN** existe uma linha PENDING, o post segue DRAFT, `SalesPostDispatchQueueService.enqueue` não foi chamado e não há AuditLog `SALES_POST_APPROVED`

#### Scenario: Post alheio ou inexistente
- **WHEN** o modelo propõe `agendar_post` com o `postId` do usuário B (ou um uuid inexistente) na sessão de A
- **THEN** a ferramenta devolve observação de erro genérica, nenhuma linha `ChatPendingAction` é criada e o evento `proposed_action` não é emitido

#### Scenario: Horário inválido na proposta
- **WHEN** `scheduledAt` está no passado ou além de 30 dias
- **THEN** nenhuma ação é criada e a observação diz o intervalo aceito

#### Scenario: userId nunca nos params
- **WHEN** o modelo envia `userId` em `params`
- **THEN** o schema estrito recusa, o handler não roda e a coluna `params` nunca contém `userId`

#### Scenario: Um post por ação
- **WHEN** o modelo chama `agendar_post` com `postId` array ou com campos de canal/texto
- **THEN** a validação estrita recusa; alvos e texto só vêm do post no banco (sem envio em massa)

#### Scenario: Teto de pendentes
- **WHEN** o usuário já tem 5 ações PENDING não expiradas
- **THEN** a proposta nova é recusada com observação clara e nada é criado

### Requirement: Resumo da ação montado no servidor

O sistema SHALL expor `GET /chatbot/actions/:id` (ChatbotEnabledGuard, autenticado, throttled) devolvendo `{id, tool, status, summary, expiresAt, undoableUntil?, result?}` validado por novo schema em `contract/`, com `summary` montado do banco (prévia do post, canais, `scheduledAt` em ISO e BRT, aviso de silêncio do WhatsApp quando aplicável), nunca de texto do modelo.

#### Scenario: Resumo do banco
- **WHEN** A consulta a própria ação PENDING
- **THEN** 200 com `summary` derivado do post atual e `status: "PENDING"`; texto injetado no turno do modelo não aparece no corpo

#### Scenario: Ação de outro usuário
- **WHEN** B consulta, confirma, cancela ou desfaz a ação de A
- **THEN** 404 e nenhuma linha muda

### Requirement: Confirmação explícita, idempotente e revalidada

O sistema SHALL confirmar por `POST /chatbot/actions/:id/confirm` (nunca por ferramenta). A confirmação SHALL fazer `updateMany where {id,userId,status:PENDING,expiresAt>now}` para CONFIRMING (`count==1` vence), reparsear `params` com `CHAT_TOOLS`, revalidar dono do post, status DRAFT, `assertCanPublish`, `assertCanUsePlatforms`, conexões ativas, cadência e teto diário em `scheduledAt`, chamar `SalesPostsService.scheduleDraft` (CAS em DRAFT, persiste `scheduledAt`, enfileira com `runAt`) e gravar CONFIRMED com `result` e AuditLog `CHAT_ACTION_CONFIRMED` (só ids) além do `SALES_POST_APPROVED` existente (BR-CHAT-016).

#### Scenario: Confirmar duas vezes cria uma vez
- **WHEN** A confirma a mesma ação duas vezes em sequência
- **THEN** ambas respondem 200 com o mesmo corpo, o post tem um agendamento e há um único job `sales-post-dispatch-<id>`

#### Scenario: Confirmações paralelas
- **WHEN** duas requisições `confirm` chegam ao mesmo tempo
- **THEN** só uma faz a transição PENDING -> CONFIRMING; a outra devolve o resultado guardado ou 409 `CHAT_ACTION_IN_PROGRESS`; um post, um job

#### Scenario: Ação expirada
- **WHEN** `expiresAt` já passou
- **THEN** 410 `CHAT_ACTION_EXPIRED`, status EXPIRED, nada enfileirado

#### Scenario: Ação obsoleta
- **WHEN** o horário passou do mínimo de 1 min, ou o post deixou de ser DRAFT, ou mudou de dono ou de canais
- **THEN** 422 `CHAT_ACTION_STALE`, status FAILED com `errorCode`, nada enfileirado

#### Scenario: Plano e cadência reexecutados
- **WHEN** entre a proposta e a confirmação o plano perdeu automação, a cota acabou ou outra publicação ficou a menos do intervalo mínimo no canal
- **THEN** a confirmação devolve o código do gate (403 do plano, 429 `CADENCE_TOO_SOON` com `nextAvailableAt`), nada é agendado e o resultado não é CONFIRMED

#### Scenario: Retomada de CONFIRMING preso
- **WHEN** uma ação está CONFIRMING há mais de 60 s e o post já está SCHEDULED com o mesmo `scheduledAt`
- **THEN** a nova confirmação grava CONFIRMED sem novo job nem nova cota

#### Scenario: Redis fora
- **WHEN** o Redis (cota diária) está indisponível na confirmação
- **THEN** a resposta é 503, nada é agendado e a ação continua PENDING (falha fechada); a proposta não usa Redis (só grava a linha PENDING no banco)

#### Scenario: Conteúdo do post mudou desde a proposta
- **WHEN** o texto, a mídia ou os destinos do post mudam (ex.: edição em outra aba) entre a proposta e a confirmação
- **THEN** a confirmação responde 422 `CHAT_ACTION_STALE`, a ação vira FAILED, nada é agendado e a cota diária não é cobrada

#### Scenario: Cancelar
- **WHEN** A chama `POST /chatbot/actions/:id/cancel` numa ação PENDING
- **THEN** status CANCELED, post inalterado; em ação já CONFIRMED a resposta é 409

### Requirement: Desfazer enquanto não despachou

O sistema SHALL permitir `POST /chatbot/actions/:id/undo` em ação CONFIRMED até `scheduledAt - 60 s`, chamando `SalesPostsService.cancelScheduled` (SCHEDULED -> CANCELED com CAS, só se nenhum alvo foi reivindicado ou enviado, remove o job do BullMQ e grava AuditLog) e gravando UNDONE; depois disso ou após despacho SHALL responder 409 `CHAT_ACTION_NOT_UNDOABLE` (BR-CHAT-017, BR-PUB-001).

#### Scenario: Desfazer antes do envio
- **WHEN** A desfaz uma ação CONFIRMED cujo `scheduledAt` está a mais de 60 s
- **THEN** o post vira CANCELED (alvos também), o job some da fila, a ação fica UNDONE e `undoneAt` é preenchido

#### Scenario: Desfazer depois do despacho
- **WHEN** algum alvo já está reivindicado ou SENT, ou faltam menos de 60 s
- **THEN** 409 `CHAT_ACTION_NOT_UNDOABLE`, post e job intactos

#### Scenario: Desfazer duas vezes
- **WHEN** A repete o undo de uma ação UNDONE
- **THEN** 200 com o mesmo corpo, sem segunda escrita

#### Scenario: Transição nova
- **WHEN** `assertValidSalesPostTransition('SCHEDULED','CANCELED')` roda
- **THEN** não lança; `SENT -> CANCELED` e `FAILED -> CANCELED` continuam lançando

### Requirement: Tetos técnicos e retenção

O sistema SHALL aplicar em `chat-limits.ts` TTL 30 min, desfazer até `scheduledAt - 60 s`, no máximo 5 ações pendentes e 20 confirmações por dia por usuário (técnico, não comercial; BR-CHAT-018), e SHALL purgar linhas terminais (CONFIRMED, CANCELED, EXPIRED, UNDONE, FAILED) pelo `DataRetentionService` conforme BR-CHAT-012.

#### Scenario: Teto diário
- **WHEN** o usuário já confirmou 20 ações no dia
- **THEN** a 21ª confirmação responde 429 com código estável e nada é agendado

#### Scenario: Purga
- **WHEN** o job de retenção roda com linha terminal mais antiga que `CHAT_RETENTION_DAYS`
- **THEN** a linha é apagada e linhas PENDING ou CONFIRMING não são tocadas

#### Scenario: Exclusão de conta
- **WHEN** o usuário é excluído
- **THEN** suas `ChatPendingAction` somem em cascata; apagar a conversa só zera `conversationId`

### Requirement: Ferramentas de leitura de rascunhos e produtos

O sistema SHALL registrar `listar_rascunhos` e `listar_meus_produtos` (efeito `read`, schema estrito sem `userId`, `where: { userId }`) devolvendo no máximo 10 itens com `id` e prévia curta sanitizada (`sanitizeChatText`, `wrapToolData`), sem link de afiliado, imagem nem segredo.

#### Scenario: Isolamento
- **WHEN** A chama `listar_rascunhos` com rascunhos de A e de B no banco
- **THEN** só os de A aparecem, só os em DRAFT, e a query recebeu `where.userId` de A

#### Scenario: Lista vazia
- **WHEN** o usuário não tem produtos
- **THEN** a saída é lista vazia sem erro e sem item inventado

### Requirement: Prompt e comportamento do modelo

O prompt do sistema SHALL ter nova versão e instruir o modelo a dizer "aguardando sua confirmação" após propor uma ação, nunca afirmar que agendou ou publicou e nunca prometer venda ou comissão (BR-CHAT-007).

#### Scenario: Texto após proposta
- **WHEN** o agente (modelo falso) propõe `agendar_post` e responde "agendado com sucesso"
- **THEN** a resposta é considerada inválida; isso é checado pelo eval #904 (pendente), não há filtro em runtime nesta mudança
