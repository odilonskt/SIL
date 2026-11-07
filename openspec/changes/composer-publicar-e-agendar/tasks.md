## 1. Schema e config

- [ ] 1.1 `schema.prisma` + migration `20261107030000_composer_publish` (expand-only): `SalesPost.idempotencyKey`,
  `SalesPost.idempotencyHash`, `@@unique([userId, idempotencyKey])`, `SalesPostTarget.message`. Verificar com
  `cd packages/backend && DATABASE_URL=postgresql://u:p@localhost:5432/x yarn -s prisma:generate && yarn -s type-check`
- [ ] 1.2 `env.schema.ts` + `docs/ENVIRONMENT_VARIABLES.md`: `COMPOSER_DEDUPE_WINDOW_HOURS`,
  `COMPOSER_MIN_CHANNEL_INTERVAL_MINUTES` com padrão. Verificar com `cd packages/backend && yarn -s test --testPathPattern=env.schema`

## 2. Reuso (cota, fila, dispatch)

- [ ] 2.1 `PlanAccessService.assertCanPublish(userId, db?)` sem contar `DRAFT`; `approve()` chama `assertCanPublish`.
  Verificar com `cd packages/backend && yarn -s test --testPathPattern="plan-access|sales-posts.service"`
- [ ] 2.2 `SalesPostDispatchQueueService.enqueue(id, runAt?)` com `jobId` determinístico e `delay`; `AutomationModule`
  exporta a fila; `dispatch` envia `target.message ?? salesPost.message`. Verificar com
  `cd packages/backend && yarn -s test --testPathPattern="sales-posts.service|dispatch"`

## 3. Composer

- [ ] 3.1 `publish-guard.service.ts` (dedupe + cadência com `nextAvailableAt`) e testes. Verificar com
  `cd packages/backend && yarn -s test --testPathPattern=publish-guard`
- [ ] 3.2 DTO (`mode`, `scheduledAt`, `confirmDuplicate`), controller (`Idempotency-Key`, 201/200) e `ComposerService`
  (texto por alvo, transação com trava, idempotência, limite de texto, limpeza se enqueue falhar). Verificar com
  `cd packages/backend && yarn -s test --testPathPattern=composer`
- [ ] 3.3 Specs de cada critério da #208: idempotência, dedupe, cadência, cota sem rascunho órfão, concorrência na última
  vaga. Verificar com `cd packages/backend && yarn -s test --testPathPattern=composer.publish`

## 4. Verificação final

- [ ] 4.1 `cd packages/backend && yarn -s type-check && yarn -s lint:check && yarn -s test` (e2e não roda: sem Postgres/Redis locais)
