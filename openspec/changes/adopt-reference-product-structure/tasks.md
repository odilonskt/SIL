## 1. Backend (executor: backend)

- [ ] 1.1 Testes primeiro: gate AUTOMATIC por plano (403, 201, semi sempre, rebaixamento gera rascunho) e `GET /content/generations` (isolamento, DTO 400, 401). Verificar com `yarn --cwd packages/backend test plan-access campaigns content` (falham antes).
- [ ] 1.2 Decisão do dono registrada: valor de `automaticModeEnabled` por plano. Verificar com `grep -n "automaticModeEnabled" packages/backend/prisma/seed.ts`.
- [ ] 1.3 `Plan.automaticModeEnabled` em `schema.prisma`, migração nova com `prisma migrate dev --create-only` (nunca reset), `prisma:generate`, seed. Verificar com `yarn --cwd packages/backend prisma:generate && yarn --cwd packages/backend prisma migrate deploy`.
- [ ] 1.4 `PlanAccessService.assertCanUseAutomaticMode` usado por `campaigns.service.ts` (criação e disparo). Verificar com `yarn --cwd packages/backend test plan-access campaigns`.
- [ ] 1.5 `GET /content/generations` com DTO validado e `where: { userId }`. Verificar com `yarn --cwd packages/backend test content && yarn --cwd packages/backend type-check`.

## 2. Frontend, em ordem de impacto na conversão (executor: frontend)

- [ ] 2.1 Testes primeiro: FAQ com 10 itens, teclado e `aria-expanded`, sem "R$" nem métrica; bloco problema/solução sem número; paridade nos 7 idiomas. Verificar com `yarn --cwd packages/frontend test faq messages` (falham antes).
- [ ] 2.2 FAQ de 10 perguntas e bloco problema/solução (respeitar teto de seções de `minimal-ui-source.test.ts`). Verificar com `yarn --cwd packages/frontend test faq minimal-ui-source messages`.
- [ ] 2.3 Testes e matriz de planos na rota de preços da #149 (incluído/não incluído, nulo = ilimitado, CTA por plano, sem "mais vendido"); depende de 1.3. Verificar com `yarn --cwd packages/frontend test plans messages`.
- [ ] 2.4 Vitrine de ofertas: já coberta pela #289; nenhuma tarefa nova. Verificar com `gh issue view 289`.
- [ ] 2.5 Testes e menu agrupado i18n sem link morto, com tema e idioma no shell. Verificar com `yarn --cwd packages/frontend test app-sidebar dashboard-shell messages`.
- [ ] 2.6 Tela de histórico de gerações (carga, vazio, erro); depende de 1.5. Verificar com `yarn --cwd packages/frontend test generations`.
- [ ] 2.7 Banner de push sem pedir permissão sozinho; depende da #192. Verificar com `yarn --cwd packages/frontend test push-banner`.
- [ ] 2.8 Verificar tudo com `yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend lint:check`.

## 3. QA (executor: qa)

- [ ] 3.1 Percorrer cada cenário dos 5 specs desta change; abrir `[qa]` para defeitos, sem corrigir produto. Verificar com `gh issue list --search "[qa]" --state open`.
- [ ] 3.2 Varredura de cópia: grep dos textos novos em `messages/*.json` por frases do concorrente e por números/percentuais não rotulados "Exemplo". Verificar com `grep -rnE "[0-9]+ ?%|70%|pizza" packages/frontend/messages`.
- [ ] 3.3 Acessibilidade: FAQ, matriz e menu por teclado e leitor de tela. Verificar com `yarn --cwd packages/frontend test a11y`.

## 4. Workflow follow-up

- Após cada grupo: qa, depois análise de devops (migração aditiva em produção), revisão e `openspec archive adopt-reference-product-structure` só após revisão.
- Limites registrados, sem tarefa: monitor de grupos de WhatsApp e publicação em grupos comuns (sem API oficial); ver #176 e #189.
