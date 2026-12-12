## 1. Cliente Gemini compartilhado (executor: ia)

- [x] 1.1 Escrever `gemini.client.spec.ts` (multi-turno, tools, retry 1x em 429/5xx/timeout, uso com `toolUsePromptTokenCount`, thoughtSignature verbatim se exigido) e confirmar na doc atual do Gemini. Verificar com `yarn --cwd packages/backend test --testPathPatterns="gemini"`
- [x] 1.2 Criar `modules/shared/ai/gemini.client.ts` e delegar `AiContentService.callProvider` sem mudar comportamento. Verificar com `yarn --cwd packages/backend test --testPathPatterns="ai-content|gemini"`

## 2. Registry e loop (executor: ia)

- [x] 2.1 Specs do loop com ferramentas e cliente falsos: desconhecida, parâmetro inválido, erro sem stack, userId do modelo recusado, act só cria pendente, resposta inválida. Verificar com `yarn --cwd packages/backend test --testPathPatterns="chatbot"`
- [x] 2.2 Implementar `chatbot/tools/` (tipo + registry vazio), `agent/` (loop, portas `PendingActionStore`, `ChatUsageRecorder`, `ChatQuotaGuard`), `z.toJSONSchema` sem `$schema`/`additionalProperties`. Verificar com `yarn --cwd packages/backend test --testPathPatterns="chatbot"`

## 3. Tetos e env (executor: ia)

- [x] 3.1 Specs de passos, tempo, tokens, custo (`AI_COST_CEILING_CENTS`), resultado grande e `env.schema` (`CHAT_MAX_STEPS`, `CHAT_RUN_TIMEOUT_MS` só baixam). Verificar com `yarn --cwd packages/backend test --testPathPatterns="chatbot|env.schema"`
- [x] 3.2 Constantes em `contract/chat-limits.ts`, env em `env.schema.ts`, `docs/ENVIRONMENT_VARIABLES.md`. Verificar com `yarn --cwd packages/backend type-check`

## 4. Prompt e módulo (executor: ia)

- [x] 4.1 Specs de versão no log e conteúdo do prompt; criar `CHAT_SYSTEM_PROMPT`/`CHAT_SYSTEM_PROMPT_VERSION`. Verificar com `yarn --cwd packages/backend test --testPathPatterns="chatbot"`
- [x] 4.2 `ChatbotModule` só com providers, fora do `AppModule`. Verificar com `yarn --cwd packages/backend lint:check`

## 5. Regras de negócio (executor: ia)

- [x] 5.1 Atualizar `docs/business-rules/CHATBOT.md` (BR-CHAT-002/003/004/006; novo BR-CHAT-009; 008 aberta) e o catálogo. Verificar com `yarn --cwd packages/backend type-check`

## 6. Fechamento

- [x] 6.1 Suíte final e lint. Verificar com `yarn --cwd packages/backend test --testPathPatterns="chatbot|ai-content|gemini|env.schema"` e `yarn --cwd packages/backend lint:check`
