## Why

A tabela de planos em `/precos` (`packages/frontend/src/components/pricing/pricing-matrix.tsx`) só mostra uma linha
quando `GET /payments/plans` envia o campo em todos os planos. O front já lê `automaticModeEnabled`, mas o model
`Plan` (`packages/backend/prisma/schema.prisma`) não tem esse campo, então a linha "Modo automático" nunca aparece.
O mesmo vale para `maxAiGenerationsPerMonth`: existe no schema, mas `PLAN_SELECT` em
`packages/backend/src/modules/payments/payments.service.ts` não o seleciona, e a linha de gerações de IA também some.
Hoje o acesso à automação é decidido por `PlanFeatureGuard` -> `PlanAccessService.hasApiAccess` (flag `apiEnabled`),
sem um campo próprio que a tabela possa mostrar.

## What Changes

- Backend: `Plan.automaticModeEnabled Boolean @default(false)` via NOVA migration (nunca editar existente).
- Seed liga o campo nos planos pagos que hoje têm automação (os mesmos com `apiEnabled: true`).
- `PlanAccessService` passa a ter um único ponto para a decisão "plano tem automação"; `PlanFeatureGuard` e
  `CampaignsService` usam esse ponto (comportamento atual preservado).
- `GET /payments/plans` passa a incluir `automaticModeEnabled` e `maxAiGenerationsPerMonth`.
- Frontend: nova linha informativa `marketplaces` (texto, sem número) na tabela e textos novos no namespace
  `Pricing` de `packages/frontend/messages/*.json` (7 idiomas), copy própria; atualizar `pricing-matrix.test.tsx`.
- Fora de escopo (e proibido): monitor de grupos de WhatsApp e "sistema próprio nos grupos". Também fora, por não
  haver claim verificado: arte Stories/Status, horário ideal por IA, feed curado por IA, busca automática.
  Nenhum texto, marca ou preço de concorrente é copiado.

## Capabilities

### New Capabilities
- `plan-catalog`: o que o catálogo público de planos (`GET /payments/plans`) expõe e como `/precos` o exibe.

### Modified Capabilities
Nenhuma (as specs existentes não cobrem planos).

## Impact

- `packages/backend/prisma/schema.prisma`, nova pasta em `packages/backend/prisma/migrations/`, `prisma/seed.ts`.
- `packages/backend/src/modules/shared/plan-access/plan-access.service.ts` (+ spec),
  `modules/automation/guards/plan-feature.guard.ts`, `modules/campaigns/campaigns.service.ts`,
  `modules/payments/payments.service.ts` (+ spec).
- `packages/frontend/src/components/pricing/pricing-matrix.tsx` (+ test), `packages/frontend/src/components/settings/types.ts`,
  `packages/frontend/messages/{ar,en,es,ja,ko,pt,zh}.json`.
- Migration: expand-only (coluna com default constante + backfill por `apiEnabled`). Sem novas variáveis de ambiente.
