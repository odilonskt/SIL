Rodar com 1 worker: `node ../../node_modules/jest/bin/jest.js <padrão> --maxWorkers=1` em `packages/backend`.

## 0. Decisão do dono

- [ ] 0.1 Confirmar dois tetos distintos (conexões × bots prontos ativos) e os valores de `maxActiveBots` por plano. Verificar com o `proposal.md` atualizado

## 1. Backend

- [x] 1.1 Schema: `BotTemplate`, `Campaign.botTemplateId`, `Plan.maxActiveBots` (default 0), migration. Verificar: `prisma generate` e `tsc --noEmit`
- [x] 1.2 Domínio puro: visibilidade do bot e comparação de tier. Verificar: `jest bot-templates/domain`
- [x] 1.3 `PlanAccessService.assertCanActivateBot` (assinatura, `maxActiveBots`). Verificar: `jest plan-access.service`
- [x] 1.4 Ativação (D3) numa transação, reaproveitando a validação de `CampaignsService`. Verificar: `jest bot-templates/application`
- [x] 1.5 Conferir e, se preciso, ajustar para limite de plano e anti-banimento não virarem `FAILED` (D6). Verificar: `jest campaigns.service`
- [x] 1.6 Rotas do cliente `/bots/templates` e do admin `/admin/bot-templates` (`@Roles('ADMIN')`), DTOs e Swagger. Verificar: spec de controller e e2e de 401/403
- [x] 1.7 Specs de segurança: bot alheio → 404; conexão alheia → 404; override não afrouxa o modelo
- [x] 1.8 Docs: `docs/BOT_TEMPLATES.md`, linha em `docs/README.md`, novas BR- em `docs/business-rules/CAMPAIGNS.md` e no catálogo

- [x] 1.9 Lista do admin com filtros `kind`, `isActive`, `minTier` e `owner { id, name }` (#579). Verificar: `jest bot-templates`
- [x] 1.10 Backend da análise por bot: `GET /analytics/bots` e `/analytics/bots/:id` (#581). Verificar: `jest bot-analytics`

## 2. Frontend (issues separadas)

- [ ] 2.1 Admin: criar e editar modelos
- [ ] 2.2 Cliente: galeria de bots e assistente bot → QR Code → grupo
- [ ] 2.3 Análise por bot (backend em #581 feito; UI na mesma issue)
