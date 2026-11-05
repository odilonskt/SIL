Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz); a partir do WSL use
`cmd.exe /c "cd /d <caminho> && yarn ..."`. **Pré-requisito de toda esta lista**: `unify-email-sending-layer` (#164)
precisa estar mesclado em `main` antes da tarefa 1.1 — confirmar que `MailService.enqueue`/`EmailOutboundQueueService`
existem antes de começar. Nenhum dado de cartão, segredo de provedor de pagamento ou e-mail real entra em teste, log
ou PR.

## 1. `EmailType` novo e `BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS` (backend)

- [x] 1.1 Confirmar em `shared/mail/queue/email-outbound-queue.service.ts` (pós-merge de #164) o union `EmailType` e
      acrescentar os seis valores: `billing.payment-approved`, `billing.payment-failed`, `billing.plan-changed`,
      `billing.subscription-expiring`, `billing.subscription-expired`, `billing.subscription-canceled`. Verificar
      com `yarn --cwd packages/backend type-check`
- [x] 1.2 Em `config/env.schema.ts`, acrescentar `BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS:
      z.coerce.number().int().positive().default(3)`; documentar em `.env.example`/`docs/ENVIRONMENT_VARIABLES.md`.
      Verificar com `yarn --cwd packages/backend test --testPathPattern=env.schema`

## 2. `billing.payment-approved` e `billing.plan-changed` (backend)

- [x] 2.1 Escrever `payments.service.billing-email.spec.ts`: pagamento aprovado (Mercado Pago e Stripe, os dois
      caminhos) chama `MailService.sendPaymentApprovedEmail` com valor/plano/data lidos de `Payment`/`Plan`, nunca do
      corpo do webhook; reenvio do mesmo `data.id`/evento (já `CONFIRMED`) não chama o método de novo. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=payments.service.billing-email` falhando por o método
      ainda não existir
- [x] 2.2 Escrever o caso de `billing.plan-changed`: usuário com `Subscription.planId = A` pagando o plano `B` chama
      `sendPlanChangedEmail` com os dois nomes de plano; primeira assinatura e renovação do mesmo plano NÃO chamam
      esse método. Verificar com o mesmo comando de 2.1, agora cobrindo os três casos (upgrade, primeira compra,
      renovação)
- [x] 2.3 Implementar em `MailService`: `sendPaymentApprovedEmail(data)` e `sendPlanChangedEmail(data)`, cada um
      montando `EmailJobData` com `flow: 'transactional'`, `emailType` correspondente e `dedupeKey` conforme a
      tabela de `design.md` (`Payment.id` para o recibo; `<Payment.id>:<planId antigo>:<planId novo>` para a troca),
      chamando `EmailOutboundQueueService.enqueue`. Em `payments.service.ts`, antes do `subscription.upsert` em
      `activateSubscriptionFromPayment` e `activateSubscriptionFromNormalizedEvent`, consultar o `planId` atual da
      assinatura (se houver) para decidir entre os dois gatilhos; chamar o `MailService` depois que `Payment` já
      estiver `CONFIRMED`. Verificar com `yarn --cwd packages/backend test --testPathPattern="payments.service|mail.service" && yarn --cwd packages/backend type-check`

## 3. `billing.payment-failed` (Mercado Pago) (backend)

- [x] 3.1 Escrever o caso em `payments.service.billing-email.spec.ts`: `fetchRealPayment` retornando `status:
      'rejected'` ou `'cancelled'` chama `sendPaymentFailedEmail` com `jobId` derivado de `<id do pagamento>:<status>`;
      nenhum campo de cartão é passado ao método (assert sobre o shape do argumento); um evento Stripe `IGNORED` NÃO
      chama esse método. Verificar com `yarn --cwd packages/backend test --testPathPattern=payments.service.billing-email`
      falhando por o método ainda não existir
- [x] 3.2 Implementar `sendPaymentFailedEmail` em `MailService` (mesmo padrão de 2.3) e a chamada em
      `handleMercadoPagoWebhook`, ramificando por `payment.status` depois de `fetchRealPayment` (sem alterar o
      caminho `approved` nem a gravação de `WebhookEvent` já existente/pendente de `fix-payment-webhook-idempotency`).
      Verificar com `yarn --cwd packages/backend test --testPathPattern=payments.service && yarn --cwd packages/backend type-check`

## 4. Job diário de expiração e os dois e-mails de vencimento (backend)

- [x] 4.1 Escrever `billing-email-scheduler.processor.spec.ts`: dado um conjunto de `Subscription` com `expiresAt`
      em várias distâncias de "agora" (antes da janela, dentro da janela de aviso, exatamente vencendo, vencida há 2
      dias, vencida há 10 dias), o processor chama `sendSubscriptionExpiringEmail` só para as dentro da janela de
      `BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS` dias e `sendSubscriptionExpiredEmail` só para as vencidas dentro da
      janela de 7 dias para trás; rodar duas vezes com os mesmos dados produz o mesmo `jobId` por assinatura (não
      literalmente "não duplica envio", isso já é garantido pela fila de #164 — o teste cobre que o `jobId` é
      estável). O processor NÃO escreve em `Subscription` (mock do Prisma sem `update`/`upsert` chamado). Verificar
      com `yarn --cwd packages/backend test --testPathPattern=billing-email-scheduler` falhando por a classe ainda
      não existir
- [x] 4.2 Implementar `packages/backend/src/modules/payments/billing-email-scheduler/` (module + processor),
      registrando a fila (nome a definir, ex. `billing-subscription-expiry`) via o `QueueModule` compartilhado de
      #164 e o `upsertJobScheduler` no `onModuleInit`, mesmo padrão de `data-retention.module.ts`. Implementar
      `sendSubscriptionExpiringEmail`/`sendSubscriptionExpiredEmail` em `MailService` com os `dedupeKey` da tabela de
      `design.md`. Verificar com `yarn --cwd packages/backend test --testPathPattern=billing-email-scheduler && yarn --cwd packages/backend type-check`
- [x] 4.3 Importar o novo module em `app.module.ts`. Verificar com `yarn --cwd packages/backend test` (suíte
      completa) passando

## 5. `billing.subscription-canceled` (depende de `fix-payment-webhook-idempotency`, pode ficar para depois) (backend)

- [ ] 5.1 Confirmar se `PlanAccessService.revokePaidPlan` já existe (pós-merge de `fix-payment-webhook-idempotency`).
      Se ainda não existir, parar aqui e deixar este grupo para uma execução futura, sem bloquear os grupos 1-4.
      Verificar com `grep -n "revokePaidPlan" packages/backend/src/modules/shared/plan-access/plan-access.service.ts`
- [ ] 5.2 Escrever o teste: `revokePaidPlan(userId)` chamado a partir de reembolso/chargeback dispara
      `sendSubscriptionCanceledEmail` com `jobId` derivado de `<Payment.id>:<'refunded'|'charged_back'>`. Verificar
      com `yarn --cwd packages/backend test --testPathPattern=payments.service.billing-email` falhando por o método
      ainda não existir
- [ ] 5.3 Implementar `sendSubscriptionCanceledEmail` em `MailService` e a chamada no ponto onde
      `fix-payment-webhook-idempotency` invoca `revokePaidPlan`. Verificar com
      `yarn --cwd packages/backend test --testPathPattern="payments.service|mail.service" && yarn --cwd packages/backend type-check`

## 6. Regressão completa

- [x] 6.1 Rodar a suíte completa do backend (unit) para garantir que nenhum teste existente de `payments`,
      `mail`, `campaigns`/`automation` (fila compartilhada) quebrou. Verificar com
      `yarn --cwd packages/backend test` passando
- [x] 6.2 `type-check` do backend completo. Verificar com `yarn --cwd packages/backend type-check` passando
