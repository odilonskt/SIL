## 1. Docs de regra (backend)

- [x] 1.1 Criar `docs/business-rules/CHATBOT.md` (BR-CHAT-001 a 008) e a seção "Chatbot" no catálogo, com contagem no resumo. Verificar com `grep -c "BR-CHAT-" docs/business-rules/BUSINESS_RULES_CATALOG.md`

## 2. Testes primeiro (backend)

- [x] 2.1 Escrever os `*.spec.ts` dos cenários (limite, ferramenta desconhecida, parâmetro, `userId`, papel no DTO, fonte do funil, eventos, erro sem stack, fixture). Verificar com `yarn --cwd packages/backend test --testPathPatterns=modules/chatbot` (falham antes do código)

## 3. Contrato (backend)

- [x] 3.1 Implementar `chat-limits.ts`, `chat-message.schema.ts`, `chat-stream-event.schema.ts`, `chat-tools.ts`, `funnel-stage.ts`, `index.ts` e a fixture. Verificar com `yarn --cwd packages/backend test --testPathPatterns=modules/chatbot` (conferir o número de passed)
- [x] 3.2 Implementar `dto/send-chat-message.dto.ts` com class-validator. Verificar com `yarn --cwd packages/backend test --testPathPatterns=modules/chatbot` (conferir passed)

## 4. Qualidade (backend)

- [x] 4.1 Verificar com `yarn --cwd packages/backend lint:check`
- [x] 4.2 Verificar com `yarn --cwd packages/backend type-check`
