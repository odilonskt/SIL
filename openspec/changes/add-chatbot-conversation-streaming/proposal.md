## Por quê

O núcleo do agente (`add-chatbot-agent-core`) não tem rota, persistência nem cota real. A issue #880 (parte back de #855) entrega a conversa com histórico no servidor, streaming SSE, cancelamento e cota técnica. O núcleo adiou para cá o `AbortSignal` e o histórico carregado no servidor (`add-chatbot-agent-core/design.md`, "Adiado para #855").

## O que muda

- Models `ChatConversation` e `ChatMessage` (migration nova, feita por outro agente; esta spec não toca `schema.prisma`). Sem partes do modelo, `thoughtSignature` nem eventos de ferramenta; o histórico volta ao agente como `{role,text}`. Sem escrita em `AiGeneration`.
- Rotas (JWT global): `POST /chatbot/messages` (SSE via `@Res`), `GET /chatbot/conversations`, `GET /chatbot/conversations/:id/messages`, `DELETE /chatbot/conversations/:id`.
- Histórico carregado no servidor por `{conversationId,userId}`; histórico no corpo é ignorado.
- Cancelamento: `res` `close` aborta; `signal` em `ChatRunInput` até o cliente Gemini.
- Trava Redis por (usuário, conversa); teto técnico por minuto e por dia com contador Redis que falha fechado; `ChatQuotaGuard` real (conta ativa, assinatura, teto técnico, orçamento global opcional).
- Retenção `CHAT_RETENTION_DAYS` (padrão 90) no `DataRetentionService`; cascata na exclusão da conta.
- Flag `CHATBOT_ENABLED` (padrão false): `ChatbotModule` entra no `AppModule`, o controller responde 404 com a flag desligada.
- nginx sem buffering para `/api/`.
- Fora de escopo: tela do chat (#855 front), ferramentas reais (#856/#858), cota por plano (BR-CHAT-008, aberta), texto legal, escrita em `AiGeneration`.

## Capabilities

- New: `chatbot-conversation`

## Impact

- `packages/backend/prisma/schema.prisma` + migration nova (outro agente); `packages/backend/src/modules/chatbot/**` (controller, service, repo, quota, lock, `chat-limits.ts`); `agent/chat-agent.ts` e `modules/shared/ai/gemini.client.ts` (signal); `data-retention.service.ts`; `app.module.ts`; `config/env.schema.ts` (`CHATBOT_ENABLED`, `CHAT_RETENTION_DAYS`, `CHAT_GLOBAL_DAILY_COST_CENTS`, tetos por minuto/dia só baixam); nginx; `.env.example`.
- Perguntas abertas ao dono (padrão seguro já adotado): valores por plano (BR-CHAT-008); prazo de retenção e aviso de que o texto vai ao Gemini (terceiro; texto legal é do dono); orçamento global diário.
- Regras: BR-CHAT-001, 006, 008 (aberta), novas BR-CHAT-010 a 013.
