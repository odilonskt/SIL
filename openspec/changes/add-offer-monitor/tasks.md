## 0. Decisões e spike — executor: main

- [x] 0.1 Spike do Omni: a documentação confirma `MESSAGE_RECEIVED` com `group_id`/`group_name` e assinatura HMAC (`webhooks/payloads`, `webhooks/signature`). **Falta o teste ao vivo**: registrar um webhook no canal do dono e mandar uma mensagem num grupo (`docs/MIGRACAO_MONITOR.md`, seção "Teste ao vivo")
- [ ] 0.2 Dono responde as perguntas abertas do `proposal.md` (teto por plano, domínios do scanner, LGPD, teto de leitura)

## 1. Backend — política e domínio — executor: backend

- [x] 1.1 Testes primeiro (função pura, relógio injetável): piso do intervalo com padrões e com `ZAPI_HOURLY_CAP` alterado, janela cortada pelo silêncio, dedupe, validade, fila cheia descarta a mais antiga. Verificar com `yarn --cwd packages/backend test --testPathPattern=offer-monitor`
- [x] 1.2 Migration nova (`OfferMonitor`, `OfferMonitorSource`, `MonitorOffer`, `Plan.maxMonitors`, `Plan.maxMonitorSources` com 0) e `prisma:generate`. Verificar com `yarn --cwd packages/backend prisma:generate` e `yarn ci:agent migrations`
- [x] 1.3 Variáveis novas em `config/env.schema.ts` (`MONITOR_*`, `SCAN_*`) e `docs/ENVIRONMENT_VARIABLES.md`. Verificar com `yarn --cwd packages/backend type-check`

## 2. Backend — execução — executor: backend

- [x] 2.1 Módulo `offer-monitor`: CRUD do monitor, `GET /monitors/limits`, validação do piso, 404 por `userId`, plano via `PlanAccessService`. Verificar com `yarn --cwd packages/backend test --testPathPattern=offer-monitor`
- [x] 2.2 Job repetível do BullMQ (a cada 60 s) com ciclo reivindicado por trava otimista (`claimTick`), idempotente, publicação via `ZapiSendService`/fluxo de `SalesPost`, disjuntor `PAUSED_BY_GUARD`. Verificar com `yarn --cwd packages/backend test --testPathPattern=offer-monitor`
- [x] 2.3 Caminho comum URL → loja (`registry.detect`) → `validateProductUrl` → filtro de desconto → link de afiliado → `SalesPostsService.create`. Verificar com `yarn --cwd packages/backend test --testPathPattern=offer-monitor`
- [x] 2.4 Scanner de listagem (nunca página de produto): `egress-guard`, `robots.txt`, intervalo por URL e host, `BLOCKED_BY_SITE`. Verificar com `yarn --cwd packages/backend test --testPathPattern=page-scanner`
- [x] 2.5 Fonte grupo de WhatsApp (0.1 positivo pela documentação; **falta o teste ao vivo**): webhook, extração só de URL, hash, sem texto/autor/número, origem ≠ destino, termo de risco. Verificar com `yarn --cwd packages/backend test --testPathPattern=group-source`
- [x] 2.6 Retenção de `MonitorOffer` por job próprio diário (`offer-monitor-purge`), não pelo módulo `data-retention`. Verificar com `yarn --cwd packages/backend test --testPathPattern=offer-maintenance`

## 3. Frontend — executor: frontend

- [ ] 3.1 Assistente em passos e dashboard do monitor; intervalo mostra o piso vindo do servidor; aviso de risco antes de fonte de grupo. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=monitor`
- [ ] 3.2 Textos nos 7 idiomas em `packages/frontend/messages/`. Verificar com `yarn --cwd packages/frontend test`
- [ ] 3.3 Lint, tipos e build. Verificar com `yarn ci:frontend`

## 4. Regras de negócio, migração e docs — executor: main

- [x] 4.0 `docs/MIGRACAO_MONITOR.md` (ordem de deploy, SQL, verificação, rollback, tetos de plano, troca de provedor, teste ao vivo) e `docs/LGPD_MONITOR.md` (finalidade, dados, retenção, teste de balanceamento, para advogado). Verificar com revisão do diff

- [x] 4.1 Atualizar BR-SEC-001, BR-MKT-001 e a skill `backend-security` (hoje dizem "só API oficial, sem scraping, sem sessão pessoal") e `docs/ZAPI_WHATSAPP_GROUPS.md`; novas BR do monitor no catálogo, no mesmo PR. Verificar com revisão do diff

## 5. QA e Security — executor: qa, security

- [ ] 5.1 Aceite dos cenários da spec; teste real do piso (5 min recusado), do silêncio e do disjuntor, em navegador. Verificar com `yarn ci:agent e2e`
- [ ] 5.2 Revisão de segurança: SSRF do scanner, dado de terceiros, ownership, rate limit, laço origem/destino. Verificar com a skill `security-review`

## 6. Verificado em 2026-11-18 (backend)

Migration aplicada sobre todo o histórico em Postgres 16 descartável, sem deriva, com rollback e reaplicação limpos
(`docs/MIGRACAO_MONITOR.md`); 213 testes unitários do módulo + 23 de integração com banco real; 8 mutações manuais nas
regras críticas, todas derrubadas pelos testes; `tsc` limpo. **Não verificado:** teste ao vivo do Omni (webhook e envio
a grupo), staging/produção, frontend (grupo 3 inteiro) e QA/Security (grupo 5).
