## ADDED Requirements

### Requirement: Pagamento aprovado dispara um recibo idempotente
Quando `PaymentsService` ativa uma assinatura a partir de um pagamento aprovado (Mercado Pago `status === 'approved'`
via `activateSubscriptionFromPayment`, ou Stripe `status === 'CONFIRMED'` via `activateSubscriptionFromNormalizedEvent`),
o sistema SHALL enfileirar um e-mail `billing.payment-approved` com `jobId` determinístico derivado do id do
`Payment` gravado (`Payment.id` ou `externalReference`), de modo que reprocessar a mesma notificação de webhook
(idempotente ou não na camada de `WebhookEvent`) NUNCA produza um segundo recibo para o mesmo pagamento.

#### Scenario: Webhook approved processado uma vez
- **WHEN** o webhook de um pagamento aprovado é processado pela primeira vez
- **THEN** exatamente um e-mail `billing.payment-approved` é enfileirado com o `jobId` derivado do `Payment.id`

#### Scenario: Reenvio do mesmo webhook não duplica o recibo
- **WHEN** o mesmo `data.id` (Mercado Pago) ou o mesmo evento de checkout (Stripe) do pagamento já aprovado é
  entregue de novo, e `PaymentsService` chega a chamar o gatilho do e-mail de novo com o mesmo `Payment.id`
- **THEN** o `jobId` enfileirado é idêntico ao da primeira vez, então a fila de #164 recusa o segundo enfileiramento
  enquanto o primeiro job ainda está pendente/ativo, e no máximo um e-mail chega a ser efetivamente enviado

#### Scenario: Recibo traz valor e plano vindos do `Payment`/`Plan` persistidos
- **WHEN** o e-mail `billing.payment-approved` é montado
- **THEN** o valor, o nome do plano e a data vêm de `Payment.amount`, `Plan.name` e `Payment.createdAt`/`startedAt`
  já gravados no banco pela própria `PaymentsService`, nunca do corpo do webhook recebido nem de qualquer campo
  enviado pelo cliente

### Requirement: Pagamento recusado ou pendente avisa sem dado de cartão
Quando o Mercado Pago retorna `status` real `rejected` ou `cancelled` para um pagamento (via `fetchRealPayment`), o
sistema SHALL enfileirar um e-mail `billing.payment-failed` com orientação do que fazer (tentar novamente/verificar
forma de pagamento), e o corpo do e-mail SHALL NOT conter número de cartão, bandeira, CVV nem qualquer campo que os
providers atuais (`MercadoPagoPayment`, `NormalizedPaymentEvent`) não exponham.

#### Scenario: Pagamento recusado no Mercado Pago
- **WHEN** `fetchRealPayment` retorna `status: 'rejected'` para um `data.id` de webhook
- **THEN** um e-mail `billing.payment-failed` é enfileirado com `jobId` derivado de `<id do pagamento>` e o corpo não
  contém nenhum campo de cartão

#### Scenario: Pagamento cancelado no Mercado Pago
- **WHEN** `fetchRealPayment` retorna `status: 'cancelled'`
- **THEN** o mesmo e-mail `billing.payment-failed` é enfileirado, com o texto indicando que o pagamento foi
  cancelado (não recusado)

#### Scenario: Checkout da Stripe sem status de falha distinguível
- **WHEN** `StripeProvider.parseWebhookEvent` retorna `status: 'IGNORED'` para uma sessão de checkout que não foi
  concluída
- **THEN** nenhum e-mail `billing.payment-failed` é enfileirado (o adapter Stripe não expõe motivo de falha hoje;
  ver "Fora de escopo" em `proposal.md`) — o sistema SHALL NOT inventar um status de falha que o provider não entrega

### Requirement: Mudança de plano é distinguida de primeira assinatura e de renovação
Quando um pagamento aprovado ativa uma assinatura cujo `Subscription.planId` anterior (consultado antes do `upsert`)
é diferente do `planId` do plano recém-pago, o sistema SHALL enfileirar `billing.plan-changed` (com o nome do plano
antigo e do novo) em vez de, ou além de, `billing.payment-approved`. Quando não havia assinatura anterior (primeira
compra) ou o `planId` é o mesmo (renovação), o sistema SHALL NOT enfileirar `billing.plan-changed`.

#### Scenario: Upgrade de plano
- **WHEN** um usuário com `Subscription.planId = A` tem um pagamento aprovado para o plano `B` (`A !== B`)
- **THEN** `billing.plan-changed` é enfileirado com o nome do plano `A` e do plano `B`, lidos de `Plan`

#### Scenario: Primeira assinatura não dispara mudança de plano
- **WHEN** um usuário sem `Subscription` prévia tem um pagamento aprovado para o plano `B`
- **THEN** `billing.plan-changed` não é enfileirado; apenas `billing.payment-approved`

#### Scenario: Renovação do mesmo plano não dispara mudança de plano
- **WHEN** um usuário com `Subscription.planId = A` tem um novo pagamento aprovado também para o plano `A`
- **THEN** `billing.plan-changed` não é enfileirado; apenas `billing.payment-approved`

### Requirement: Verificação diária de expiração avisa antes e depois de vencer
Um job BullMQ diário (agendado via `upsertJobScheduler`, mesmo padrão de `data-retention.module.ts`) SHALL consultar
`Subscription` com `status = 'ACTIVE'` e, para cada uma cujo `expiresAt` esteja entre agora e agora +
`BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS` dias, enfileirar `billing.subscription-expiring`; para cada uma cujo
`expiresAt` já tenha passado (dentro de uma janela de verificação, ver `design.md`), enfileirar
`billing.subscription-expired`. O job SHALL NOT alterar `Subscription.status` nem qualquer outro campo (leitura
apenas; a expiração de acesso já é decidida por `PlanAccessService` comparando `expiresAt`, independente do job).

#### Scenario: Assinatura vence em N dias
- **WHEN** o job roda e uma `Subscription` ativa tem `expiresAt` daqui a `BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS`
  dias
- **THEN** `billing.subscription-expiring` é enfileirado para o `userId` dessa assinatura

#### Scenario: Assinatura já venceu
- **WHEN** o job roda e uma `Subscription` ativa tem `expiresAt` no passado, dentro da janela de verificação
- **THEN** `billing.subscription-expired` é enfileirado, e a `Subscription.status` não é alterada pelo job

#### Scenario: Mesmo dia não duplica o aviso
- **WHEN** o job roda duas vezes no mesmo dia (reinício da aplicação, por exemplo) para a mesma `Subscription` com o
  mesmo `expiresAt`
- **THEN** o `jobId` enfileirado é idêntico nas duas execuções, então no máximo um e-mail chega a ser enviado por
  assinatura por data de expiração

#### Scenario: Renovação adia o aviso seguinte
- **WHEN** uma assinatura que já recebeu `billing.subscription-expiring` é renovada (novo `expiresAt` mais distante)
  antes do job rodar de novo
- **THEN** o próximo aviso usa um `jobId` diferente (derivado do novo `expiresAt`), podendo ser enfileirado de novo
  quando a nova data se aproximar

### Requirement: Cancelamento confirmado cobre a revogação por estorno/chargeback
Quando `PlanAccessService.revokePaidPlan` é chamado (reembolso ou chargeback de um pagamento `CONFIRMED`, fluxo de
`fix-payment-webhook-idempotency`), o sistema SHALL enfileirar `billing.subscription-canceled` informando que o
acesso ao plano pago foi encerrado. Enquanto `revokePaidPlan` não existir no código (`fix-payment-webhook-idempotency`
ainda não mesclado), este e-mail SHALL NOT ser enviado por nenhum outro gatilho inventado.

#### Scenario: Reembolso revoga o plano
- **WHEN** `revokePaidPlan(userId)` é chamado após um reembolso confirmado
- **THEN** `billing.subscription-canceled` é enfileirado para esse `userId`, com `jobId` derivado do `Payment.id`
  reembolsado

#### Scenario: Chargeback revoga o plano
- **WHEN** `revokePaidPlan(userId)` é chamado após um chargeback
- **THEN** o mesmo e-mail `billing.subscription-canceled` é enfileirado, com texto indicando chargeback

### Requirement: Todo valor, nome de plano e data vem do servidor
Nenhum e-mail deste change SHALL usar valor monetário, nome de plano, data de expiração ou qualquer outro dado
exibido que não tenha sido lido de `Payment`, `Subscription` ou `Plan` já persistidos no momento do disparo (nunca do
corpo do webhook recebido, de query string, header ou qualquer campo controlado pelo cliente).

#### Scenario: Teste de injeção no webhook não altera o conteúdo do e-mail
- **WHEN** um webhook malformado tenta influenciar `amount`/`plan`/`status` do corpo da notificação
- **THEN** o e-mail resultante (se houver) usa exclusivamente os valores lidos do banco depois de
  `fetchRealPayment`/`parseWebhookEvent` consultarem a API oficial do provedor, nunca o corpo recebido
