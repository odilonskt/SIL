## Why

O chat (#858) já responde e pesquisa, mas `agendar_post` (efeito `act`) hoje falha fechada: `UnavailablePendingActionStore` rejeita
a criação (BR-CHAT-004). Para o usuário agendar pelo chat sem que o modelo publique sozinho, falta a máquina de confirmação:
ação pendente durável, confirmação explícita por HTTP, idempotência e desfazer. Issue #886 (back de #858).

## What Changes

- Modelo Prisma `ChatPendingAction` + migration nova; `PendingActionStore` real no lugar de `UnavailablePendingActionStore`.
- Ferramenta `agendar_post` (act): só grava a ação pendente; valida dono do post e `scheduledAt` na proposta.
- Ferramentas de leitura aditivas `listar_rascunhos` e `listar_meus_produtos` (ids e prévia curta, `where: { userId }`).
- Endpoints `GET /chatbot/actions/:id`, `POST /chatbot/actions/:id/confirm|cancel|undo` (confirmar e desfazer nunca são ferramentas).
- `SalesPostsService.scheduleDraft` e `cancelScheduled` (estende, não duplica) + transição `SCHEDULED -> CANCELED` em
  `sales-post-transitions.ts`; `resolveSchedule` do composer vira helper compartilhado.
- Teto técnico (TTL 30 min, desfazer até `scheduledAt - 60 s`, 5 pendentes e 20 confirmações por dia) em `chat-limits.ts`.
- Purga das linhas terminais pelo `DataRetentionService`; prompt com nova versão (diz "aguardando sua confirmação").
- BR-CHAT-016, BR-CHAT-017, BR-CHAT-018 e BR-PUB-001 atualizada (nova transição).

**Fora de escopo:** `gerar_anuncio` (PR seguinte, sem migration); `abrir_no_canvas` (bloqueada por #680, não registrada);
"usar resultado da busca" -> `productId` e "salvar anúncio gerado como DRAFT" (issues separadas); cota por plano (BR-CHAT-008 segue
aberta); frontend do cartão de confirmação; envio em massa (uma ação = um post).

## Capabilities

### New Capabilities
- `chatbot-actions`: ações `act` do chat com confirmação, idempotência, desfazer e ferramentas de leitura de rascunhos e produtos.

### Modified Capabilities
- Nenhuma em `openspec/specs/` (BR-PUB-001 e BR-CHAT-004 são ajustadas em `docs/business-rules/`).

## Impact

- `packages/backend/prisma/schema.prisma` + migration nova (`ChatPendingAction`, FK `User` cascade, `ChatConversation` SetNull).
- `modules/chatbot/` (store, tools, controller, contract, `chat-errors.ts`, `chat-limits.ts`, prompt), `modules/automation/`
  (`sales-posts.service.ts`, `sales-post-transitions.ts`, helper de agendamento), `modules/composer/composer.service.ts`,
  `modules/data-retention/`.
- Sem env nova (constantes técnicas). Docs: `docs/business-rules/CHATBOT.md`, `SOCIAL_CHANNELS.md`, `BUSINESS_RULES_CATALOG.md`.
