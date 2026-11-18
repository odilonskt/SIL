## 0. Decisões do dono (bloqueiam a fase 2) — executor: main

- [ ] 0.1 Responder as 4 perguntas abertas do `proposal.md` (teto por plano, custo da Z-API, revogar em uso, papéis). Verificar com leitura do proposal atualizado

## 1. Backend — executor: backend

- [ ] 1.1 Testes primeiro: USER 403 em `admin/bots`, SUPPORT/ANALYST 403 em escrita, `credential` ausente em toda resposta, vaga de outro usuário 404, 403 em troca/remoção de bot `managedByAdmin`, 409 em reatribuir bot em uso, `AuditLog` na mesma transação. Verificar com `yarn --cwd packages/backend test --testPathPattern=bots-crm`
- [ ] 1.2 Migration nova (`managedByAdmin`, `createdByAdminId`, `BotSlot` + enum + índice único parcial de vaga `OPEN`) e `prisma:generate`. Verificar com `yarn --cwd packages/backend prisma:generate` e `yarn ci:agent migrations`
- [ ] 1.3 Extrair a validação de credencial por plataforma do `SocialConnectionsService` para função de domínio única, sem mudar o comportamento atual. Verificar com `yarn --cwd packages/backend test --testPathPattern=social-connections`
- [ ] 1.4 Módulo `bots-crm` (rotas do admin e do usuário do `design.md`), `select` explícito, throttler com os dois nomes. Verificar com `yarn --cwd packages/backend tsc --noEmit`
- [ ] 1.5 Bloquear `credential` e `DELETE` em bot `managedByAdmin` no fluxo do usuário. Verificar com `yarn --cwd packages/backend test --testPathPattern=social-connections`
- [ ] 1.6 Variável do limite de vagas abertas por usuário em `config/env.schema.ts`. Verificar com `yarn --cwd packages/backend tsc --noEmit`

## 2. Frontend — executor: frontend

- [ ] 2.1 `/bots` hoje renderiza `BotsAdminPage` (visão do admin) para qualquer usuário; o backend barra com 403 (`@Roles('ADMIN')`), então o usuário comum só vê erro, sem dado exposto. Criar `UserBotsPage` e trocar. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=bots`
- [ ] 2.2 `/admin/bots`: filtros, ações, diálogos "Atribuir bot" e "Liberar vaga", credencial como `password`. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=bots`
- [ ] 2.3 Textos nos 7 idiomas em `packages/frontend/messages/`. Verificar com `yarn --cwd packages/frontend test`
- [ ] 2.4 Tipos, lint do front e build. Verificar com `yarn ci:frontend`

## 3. Regras de negócio e docs — executor: main

- [ ] 3.1 Novas BR-CHAN em `docs/business-rules/SOCIAL_CHANNELS.md` e no catálogo, no mesmo PR; atualizar `docs/TELEGRAM_DISCORD_SETUP.md`. Verificar com revisão do diff

## 4. QA e Security — executor: qa, security

- [ ] 4.1 Aceite dos cenários da spec e smoke em navegador (admin atribui, usuário vê sem token, vaga ocupada). Verificar com `yarn ci:agent e2e`
- [ ] 4.2 Revisão de segurança: credencial em resposta/log/auditoria, ownership, reatribuição, rate limit. Verificar com a skill `security-review`
