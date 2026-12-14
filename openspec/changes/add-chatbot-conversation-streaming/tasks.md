## 1. Migration (executor: migrations; em andamento por outro agente)
- [x] 1.1 Models `ChatConversation` e `ChatMessage` com cascata e índices `(userId,lastMessageAt)` e `(conversationId,createdAt)` (o `id` é só desempate do cursor; migration `20261211120000_add_chat_conversations`). Verificar com `yarn --cwd packages/backend prisma:generate`

## 2. Agente e Gemini (executor: ia)
- [x] 2.1 Testes: `signal` aborta a execução sem `error` e chega ao cliente Gemini (`AbortSignal.any` com o timeout). Verificar com `yarn --cwd packages/backend test --testPathPatterns=chatbot`
- [x] 2.2 Implementar `signal` em `ChatRunInput` e no cliente; gravar uso via `ChatUsageRecorder` e orçamento global. Verificar com `yarn --cwd packages/backend test --testPathPatterns=chatbot`

## 3. Backend (executor: backend)
- [x] 3.1 Testes de repo/service/controller: 404 de outro usuário, histórico forjado, papéis alternados, 409, 400, 403, assistente não salvo em erro/cancelamento, paginação, flag 404. Verificar com `yarn --cwd packages/backend test --testPathPatterns=chatbot`
- [x] 3.2 Testes de cota: 429, Redis fora nega, estorno, orçamento global. Verificar com `yarn --cwd packages/backend test --testPathPatterns=chatbot`
- [x] 3.3 Implementar controller SSE (`@Res`, cabeçalhos, ping, close->abort), service, repo, trava Redis `SET NX`, contador fail-closed, `ChatQuotaGuard`, constantes em `chat-limits.ts`, env Zod (`CHATBOT_ENABLED`, `CHAT_RETENTION_DAYS`, `CHAT_GLOBAL_DAILY_COST_CENTS`), `ChatbotModule` no `AppModule`. Verificar com `yarn --cwd packages/backend type-check` e `yarn --cwd packages/backend lint:check`
- [ ] 3.4 E2E das rotas contra Postgres 127.0.0.1:5433 e Redis 6379. Pendente: execução real contra Redis com senha (localmente aparece como skipped; no CI falha se o Redis não responder). Verificar com `yarn --cwd packages/backend test:e2e`

## 4. Privacidade (executor: privacidade)
- [x] 4.1 Teste e implementação da purga por `CHAT_RETENTION_DAYS` (`DataRetentionService`) e `docs/LGPD_CHATBOT.md`. Lacuna fora de escopo: os fluxos de exclusão de conta e de exportação não existem no backend; a cascata no schema cobre a exclusão quando ela existir. Verificar com `yarn --cwd packages/backend test --testPathPatterns=data-retention`

## 5. DevOps (executor: devops)
- [x] 5.1 (nginx confirmado pelo devops, sem mudança: `X-Accel-Buffering` cobre o buffering e `proxy_read_timeout` de 60 s é renovado pelo ping de 15 s; env examples feitos em `.env.example`, `.env.production.example`, `packages/backend/.env.example` e `.env.docker.example`) nginx: `proxy_buffering off` e read timeout >= 60 s em `/api/`; variáveis em `.env.example`. Verificar com `nginx -t` (ou `yarn ci:agent full`) e `grep CHATBOT_ENABLED .env.example`
