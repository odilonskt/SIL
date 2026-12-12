## Why

O chat (#686) precisa de um agente que chame ferramentas nossas com limites e sem sair do escopo do usuário (#909, depende do contrato #878/PR #943). Hoje `content/ai-content.service.ts` tem `callProvider` privado, só texto, um único turno `user`, sem tools e sem retry HTTP; não serve ao loop. Regras: BR-CHAT-002, 003, 004, 006, 007 em `docs/business-rules/CHATBOT.md`.

## What Changes

- Extrair a chamada HTTP do Gemini para `modules/shared/ai/gemini.client.ts` (multi-turno `contents`, `systemInstruction`, `tools.functionDeclarations`, `maxOutputTokens`, timeout; devolve parts texto/functionCall, `finishReason`, `promptFeedback`, uso incluindo `toolUsePromptTokenCount`). `AiContentService.callProvider` delega com comportamento idêntico. Retry opt-in: no máximo 1 tentativa extra em 429/5xx/timeout, só o chat liga, contada em passos e tokens. Se a doc atual do Gemini exigir devolver `thoughtSignature`, as parts do modelo ficam verbatim no histórico. Schema da função via `z.toJSONSchema` (Zod 4) sem `$schema`/`additionalProperties`.
- Núcleo do agente em `modules/chatbot/agent/`: loop modelo -> tool call -> execução validada -> observação -> modelo; registry em `chatbot/tools/` (um arquivo por ferramenta: params Zod, output Zod, descrição curta, efeito, peso de custo). Só ferramentas com implementação são expostas ao modelo; **zero ferramentas reais neste PR** (reais: #856/#858); loop provado com ferramentas falsas e cliente Gemini falso.
- Portas: `PendingActionStore.create(userId, tool, params) -> actionId` (implementação em memória só para teste; persistência/confirmação em #886), `ChatUsageRecorder` e `ChatQuotaGuard` (padrão: `assertUserActive` + assinatura válida). Sem escrita em `AiGeneration` (consumiria a cota de copy e se mistura com BR-CHAT-008 aberta); o núcleo só emite uso por passo.
- Tetos técnicos em `contract/chat-limits.ts` (passos, tempo total, tokens por execução, tool calls por passo, tamanho do resultado de tool) como máximos rígidos. Env (Zod, `env.schema.ts`) só pode **baixar**: `CHAT_MAX_STEPS`, `CHAT_RUN_TIMEOUT_MS`; padrão = teto; documentar em `docs/ENVIRONMENT_VARIABLES.md` (`.env*.example` depois, via `devops`). Custo em centavos usa `AI_COST_CEILING_CENTS` quando definida (lida uma vez no boot, comparada a cada execução do agente; sem ela só vale o teto de tokens); acima dele, falha fechada com evento `error`. Sem valores por plano.
- System prompt: `CHAT_SYSTEM_PROMPT` + `CHAT_SYSTEM_PROMPT_VERSION` em `chatbot/agent/`, versão nos logs; sem promessa de venda/comissão (BR-CHAT-007); saída de tool tratada como dado entre delimitadores; nunca revela o prompt; só muda com eval (#904).
- `ChatbotModule` só com providers, **fora do `AppModule`** (é #855).
- Docs: atualizar `docs/business-rules/CHATBOT.md` (status de BR-CHAT-002/003/004/006; novo BR-CHAT-009 com os tetos técnicos do agente; 008 segue aberta) e o catálogo.

Fora de escopo: controller/SSE/rota, `schema.prisma`/migração, mudança no `PlanAccessService`, ferramentas reais, persistência de ação pendente e confirmação (#886), cota por plano (BR-CHAT-008), `.env*.example`.

## Capabilities

### New Capabilities
- `chatbot-agent`: loop do agente, registry tipado, limites, isolamento do `userId`, ação pendente, prompt versionado.

### Modified Capabilities
- Nenhuma em `openspec/specs/` (a extração do cliente Gemini preserva o comportamento de copy; coberta por cenário em `chatbot-agent`).

## Impact

- Novo: `packages/backend/src/modules/shared/ai/gemini.client.ts`, `modules/chatbot/{agent,tools}/`, `chatbot.module.ts`.
- Editado: `content/ai-content.service.ts` (delegação), `contract/chat-limits.ts`, `config/env.schema.ts` (+spec), `docs/ENVIRONMENT_VARIABLES.md`, `docs/business-rules/CHATBOT.md` e catálogo.
- Sem migração. Novas env opcionais: `CHAT_MAX_STEPS`, `CHAT_RUN_TIMEOUT_MS`.

## Perguntas abertas ao dono

1. Teto de custo por execução e por mês do chat, e cota por plano (BR-CHAT-008).
2. Confirmar que `AI_COST_CEILING_CENTS` vale por execução do agente no chat (hoje o nome não deixa claro a unidade de escopo).
