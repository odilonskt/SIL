## Why

Issue #105. O webhook de pagamento ativa e revoga plano, mas hoje não deixa rastro do que chegou nem do que falhou:
`WebhookEvent` guarda só `provider`, `externalEventId` e `processedAt`, e era gravado depois do processamento (falha no
meio não deixava nada). Também nada compara o `Payment` local com o que o provedor diz, então um pagamento cuja
notificação nunca chegou só aparece como reclamação do cliente. A idempotência por status e o estorno (#33/#284) estão
na change `fix-payment-webhook-idempotency`, implementada no mesmo PR.

## What Changes

- `WebhookEvent` ganha `status` (`RECEIVED`/`PROCESSED`/`FAILED`/`IGNORED`), `attempts`, `lastError` e `receivedAt`;
  `processedAt` passa a ser opcional. Só ids e status: nunca o corpo bruto do provedor. O evento é gravado `RECEIVED`
  antes dos efeitos; falha vira `FAILED` com `lastError` truncado (500 caracteres, sem stack nem payload).
- Rota `POST /payments/webhook-events/:id/reprocess` (somente `ADMIN`, auditada como `WEBHOOK_EVENT_REPROCESSED`) que
  reprocessa um evento `FAILED` sem duplicar efeitos.
- Replay: recusa de assinatura válida fora da janela de tempo, com a decisão de janela e a pesquisa sobre `ts` na change
  `fix-payment-webhook-idempotency` (janela de 24 h, 401 genérico).
- Reconciliação diária (job BullMQ, 06:00 UTC): lista na API oficial do Mercado Pago os pagamentos dos últimos
  `RECONCILE_DAYS` dias (padrão 3) e compara com `Payment`: aprovado sem `Payment`, status divergente (inclui estornado
  no provedor e ainda `CONFIRMED` aqui) e valor divergente. O resultado vira `AuditLog` (`PAYMENT_RECONCILIATION_*`) e
  notificação aos `ADMIN`; **nunca corrige valores nem ativa/revoga plano sozinha**.
- Fora de escopo: idempotência por status e estorno (`fix-payment-webhook-idempotency`), pagamento sem plano (#92),
  interface `PaymentProvider` com janela por provedor (#101) e webhooks de outros provedores (reconciliação só cobre
  Mercado Pago; Stripe segue com o fluxo próprio, que grava a linha já `PROCESSED`).

## Capabilities

### New Capabilities
- `payment-webhook-reconciliation`: rastro de eventos de webhook com status, reprocessamento por ADMIN e reconciliação
  periódica com o provedor.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de pagamentos -->

## Impact

- `prisma/schema.prisma` (`WebhookEvent`, enum `WebhookEventStatus`) e migration `webhook_event_reconciliation_status`
  (expand only; linhas antigas viram `PROCESSED`, `receivedAt = processedAt`).
- `payments/payments.service.ts`, `payments.controller.ts`, `payments.module.ts`, novos
  `payment-reconciliation.service.ts` e `.processor.ts`, `providers/mercadopago.provider.ts` (`searchPayments`).
- Variável de ambiente nova `RECONCILE_DAYS` (`config/env.schema.ts`, `.env.example`, `docs/ENVIRONMENT_VARIABLES.md`).
- Sem dependência nova. O agendador só é registrado com `MERCADOPAGO_ACCESS_TOKEN` configurado.
