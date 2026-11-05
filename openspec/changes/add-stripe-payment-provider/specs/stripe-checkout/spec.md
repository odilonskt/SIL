## ADDED Requirements

### Requirement: Checkout Stripe exige moeda explícita, sem inferência
O endpoint de checkout SHALL exigir o campo `currency` quando `provider: "stripe"` for informado, e SHALL recusar a
requisição com `400 Bad Request` se `currency` estiver ausente — nunca inferir ou aplicar uma moeda padrão.

#### Scenario: Checkout Stripe sem moeda informada
- **WHEN** uma requisição de checkout é feita com `provider: "stripe"` e sem o campo `currency`
- **THEN** o sistema responde `400 Bad Request` sem chamar a API da Stripe

#### Scenario: Checkout Stripe com moeda informada
- **WHEN** uma requisição de checkout é feita com `provider: "stripe"` e `currency` válida (código ISO 4217,
  ex.: `"usd"`)
- **THEN** o sistema cria uma Stripe Checkout Session em modo de teste com essa moeda e com o valor em
  `plan.priceInCents` como `unit_amount` do item, sem nenhuma conversão cambial

### Requirement: Checkout Stripe roda em modo de teste
Toda Checkout Session criada pelo `StripeProvider` SHALL usar a chave configurada em `STRIPE_SECRET_KEY` sem validar
nem assumir que é uma chave de produção — não há lógica de ambiente que troque automaticamente para uma chave "live".

#### Scenario: `STRIPE_SECRET_KEY` não configurada
- **WHEN** um checkout com `provider: "stripe"` é solicitado e `STRIPE_SECRET_KEY` não está configurada
- **THEN** o sistema responde `503 Service Unavailable` informando que o checkout Stripe não está configurado, sem
  derrubar a aplicação

#### Scenario: Aplicação sobe sem Stripe configurado
- **WHEN** a aplicação inicia sem `STRIPE_SECRET_KEY` nem `STRIPE_WEBHOOK_SECRET` definidas
- **THEN** a aplicação sobe normalmente (Stripe é opcional) e todas as rotas não relacionadas a Stripe continuam
  funcionando, incluindo o checkout e o webhook do Mercado Pago

### Requirement: Webhook Stripe verifica assinatura antes de processar
O endpoint `POST /payments/webhooks/stripe` SHALL verificar a assinatura `Stripe-Signature` do corpo bruto da
requisição com `STRIPE_WEBHOOK_SECRET`, usando o SDK oficial da Stripe, antes de interpretar qualquer campo do
evento.

#### Scenario: Assinatura inválida
- **WHEN** uma requisição chega em `POST /payments/webhooks/stripe` com um cabeçalho `Stripe-Signature` que não
  confere com o corpo bruto e `STRIPE_WEBHOOK_SECRET`
- **THEN** o sistema responde `401 Unauthorized` e não grava `Payment` nem `WebhookEvent`

#### Scenario: `STRIPE_WEBHOOK_SECRET` não configurado
- **WHEN** uma requisição chega em `POST /payments/webhooks/stripe` e `STRIPE_WEBHOOK_SECRET` não está configurado
- **THEN** o sistema responde `503 Service Unavailable`, sem tentar verificar a assinatura

### Requirement: Webhook Stripe processado é idempotente por evento
Uma notificação de webhook Stripe já processada (mesmo `event.id`) SHALL ser identificada e não SHALL produzir um
segundo efeito (segundo `Payment` ativando ou duplicando assinatura).

#### Scenario: Evento Stripe repetido
- **WHEN** o mesmo evento `checkout.session.completed` (mesmo `event.id`) chega duas vezes em
  `POST /payments/webhooks/stripe`
- **THEN** a segunda chamada responde indicando duplicata e não cria um segundo `Payment` nem reativa a assinatura

### Requirement: Pagamento Stripe confirmado produz um `Payment` no mesmo formato do Mercado Pago
Quando a Stripe confirma um pagamento de teste (`checkout.session.completed` com `payment_status: "paid"`), o sistema
SHALL gravar um `Payment` com `provider: "stripe"`, `externalReference` único (id da sessão ou do *payment intent*),
`amount` e `status: "CONFIRMED"`, e SHALL ativar a `Subscription` do usuário da mesma forma que o Mercado Pago já
ativa (mesmo plano, `startedAt`/`expiresAt` por ciclo de cobrança).

#### Scenario: Checkout de teste Stripe aprovado
- **WHEN** o webhook Stripe recebe `checkout.session.completed` com `payment_status: "paid"` para uma sessão criada
  com `client_reference_id`/metadata no formato `"<userId>:<planId>"`
- **THEN** um `Payment` é gravado com `provider: "stripe"`, `status: "CONFIRMED"` e o `amount` da sessão, e a
  `Subscription` do usuário correspondente é ativada no plano referenciado

#### Scenario: Sessão sem referência reconhecível
- **WHEN** o webhook Stripe recebe um evento de pagamento confirmado cujo `client_reference_id`/metadata não segue o
  formato `"<userId>:<planId>"` ou referencia um plano inexistente
- **THEN** o sistema responde com sucesso ao webhook (evita reentrega infinita da Stripe) mas não ativa nenhuma
  assinatura, e isso é auditável (log ou `AuditLog`)
