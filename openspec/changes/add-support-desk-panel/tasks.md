## 1. Migration (executor: migrations)

- [ ] 1.1 Revisar o schema com #110: `SupportTicketMessage`, `assigneeId`, `priority`, `closedAt`, expand-only, migration NOVA. Verificar com `powershell -Command "yarn --cwd packages/backend prisma validate"`.
- [ ] 1.2 Backfill de `adminReply` existente em mensagens públicas, sem apagar a coluna. Verificar com `powershell -Command "yarn --cwd packages/backend prisma migrate deploy"` (sem reset) e `powershell -Command "yarn --cwd packages/backend type-check"`.

## 2. Backend: resposta, e-mail e ownership (executor: backend)

- [ ] 2.1 Testes antes: USER 403 na fila, chamado alheio 404, nota interna fora do payload do USER e sem e-mail, `status` inválido 400. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=support"`.
- [ ] 2.2 Implementar conversa e filtros no `SupportService` conforme #110 (sem duplicar o que ela entrega). Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=support"`.
- [ ] 2.3 Testes antes: resposta pública gera 1 e-mail ao dono, falha de e-mail não perde a mensagem, cota por chamado. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=support"`.
- [ ] 2.4 Implementar envio pela camada #164 (template #165, categoria #166) e a cota em `env.schema.ts` (Zod). Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=support"`.

## 3. Backend: contexto do cliente e auditoria (executor: backend)

- [ ] 3.1 Testes antes: helper de máscara de IP (IPv4 e IPv6) em `shared/`. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=mask"`.
- [ ] 3.2 Testes antes: DTO de contexto sem `credential`, `price`, `amount`, token ou corpo de requisição (varredura de chaves); SUPPORT e ADMIN 200, USER 403, chamado inexistente 404. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=support"`.
- [ ] 3.3 Implementar `GET` de contexto somente leitura com DTO whitelist, via `PlanAccessService` e serviços donos, erros truncados e saneados. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=support"`.
- [ ] 3.4 Testes e implementação de `AuditLog` em leitura de contexto e em cada ação do suporte; sem PII em log. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=support"`.

## 4. Frontend (executor: frontend)

- [ ] 4.1 Testes antes: painel de contexto com estado de carregamento, vazio e erro; nenhum campo financeiro renderizado; nota interna distinta e ausente na tela do USER. Verificar com `powershell -Command "yarn --cwd packages/frontend test support"`.
- [ ] 4.2 Implementar o painel de contexto no detalhe da #140 (tokens de cor, teclado, 360 px), textos em `messages/*.json` nos 7 idiomas. Verificar com `powershell -Command "yarn --cwd packages/frontend type-check"` e `powershell -Command "yarn --cwd packages/frontend test support"`.

## 5. QA, segurança e revisão (executor: qa, security, reviewer)

- [ ] 5.1 qa: aceitação dos cenários de `specs/support-desk/spec.md` com SMTP de captura. Verificar com `powershell -Command "yarn test"`.
- [ ] 5.2 security: revisar PII, vazamento de segredo no contexto, máscara de IP, auditoria e e-mail. Verificar com `powershell -Command "yarn --cwd packages/backend lint:check"`.
- [ ] 5.3 reviewer: revisão final do diff contra a spec. Verificar com `powershell -Command "yarn type-check"` e `powershell -Command "yarn build"`.

## 6. Recibo interno (BLOQUEADO: decisão fiscal, confirmação do dono e `add-admin-operations-panel`)

- [ ] 6.1 Só após o desbloqueio: testes e implementação do recibo "sem valor fiscal" gerado e reenviado pelo ADMIN; SUPPORT só pede reenvio (403 direto). Alinhar com #104. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=payments"`.
