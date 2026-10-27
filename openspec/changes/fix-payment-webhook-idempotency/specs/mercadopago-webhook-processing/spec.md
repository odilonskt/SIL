## ADDED Requirements

### Requirement: Só estados terminais gravam o evento, com idempotência por pagamento e status
`PaymentsService.handleMercadoPagoWebhook` SHALL gravar o `WebhookEvent` somente depois de processar um status terminal (`approved`, `refunded` ou `charged_back`) lido da API do Mercado Pago, com `externalEventId = "<payment id>:<status>"`, na mesma transação dos efeitos. Status não terminais SHALL responder `200` sem gravar evento e sem efeito.

#### Scenario: Pix pendente e depois aprovado
- **WHEN** chega uma notificação para o pagamento `123` com status real `pending` e, depois, outra para o mesmo `123` com status real `approved`
- **THEN** a primeira não grava `WebhookEvent` nem altera assinatura, e a segunda ativa o plano e grava `WebhookEvent` com `externalEventId = "123:approved"`

#### Scenario: Mesma aprovação entregue duas vezes
- **WHEN** a notificação do pagamento `123` com status real `approved` é entregue duas vezes
- **THEN** a segunda resposta é `{ received: true, duplicate: true }`, e `subscription.upsert` e `payment.upsert` rodaram uma única vez

#### Scenario: Entregas simultâneas
- **WHEN** duas entregas de `approved` do mesmo pagamento executam ao mesmo tempo e a inserção do `WebhookEvent` da segunda viola a chave única (`P2002`)
- **THEN** a transação da segunda é desfeita, o resultado é `duplicate: true`, e o plano é ativado uma só vez

#### Scenario: Falha no meio do processamento
- **WHEN** `subscription.upsert` lança erro numa notificação `approved`
- **THEN** nenhum `WebhookEvent` fica gravado, e a reentrega seguinte é processada

#### Scenario: Notificação com status que o servidor desconhece do corpo
- **WHEN** o corpo do webhook sugere `approved`, mas `fetchRealPayment` devolve `rejected`
- **THEN** nada é ativado e nenhum evento é gravado (o status vem sempre da API)

### Requirement: A ativação é idempotente pelo registro do pagamento
`activateSubscriptionFromPayment` SHALL NOT alterar a assinatura quando o `Payment` com `externalReference = "<payment id>"` já estiver `CONFIRMED`.

#### Scenario: Reentrega de aprovação já confirmada
- **WHEN** chega `approved` para um pagamento cujo `Payment` já está `CONFIRMED`, e o `WebhookEvent` `"<id>:approved"` não existe (linha anterior à mudança de formato)
- **THEN** `startedAt` e `expiresAt` da assinatura não mudam, e o evento passa a ser gravado

### Requirement: Valor e moeda do pagamento devem bater com o plano
Antes de ativar, o sistema SHALL comparar `Math.round(transaction_amount * 100)` com `plan.priceInCents` e `currency_id` com `BRL`. Se algum diferir, SHALL NOT ativar a assinatura nem gravar `Payment` `CONFIRMED`, SHALL gravar auditoria `PAYMENT_AMOUNT_MISMATCH` e SHALL responder `200`.

#### Scenario: Valor menor que o preço do plano
- **WHEN** o pagamento está `approved` com `transaction_amount = 1` e a `external_reference` aponta para um plano de `priceInCents = 9900`
- **THEN** a assinatura não é ativada, a auditoria `PAYMENT_AMOUNT_MISMATCH` é gravada, e a resposta é `200` com `received: true`

#### Scenario: Moeda diferente
- **WHEN** o pagamento está `approved` com `currency_id = "USD"`
- **THEN** a assinatura não é ativada e a auditoria `PAYMENT_AMOUNT_MISMATCH` é gravada

#### Scenario: Valor exato
- **WHEN** `transaction_amount = 99` e `plan.priceInCents = 9900` e `currency_id = "BRL"`
- **THEN** a assinatura é ativada

#### Scenario: Erro de ponto flutuante
- **WHEN** `transaction_amount = 19.9` e `plan.priceInCents = 1990`
- **THEN** a assinatura é ativada (comparação em centavos inteiros)

### Requirement: Reembolso e chargeback revogam o plano
Para um pagamento cujo status real seja `refunded` ou `charged_back`, o sistema SHALL, na mesma transação do evento, marcar o `Payment` como `REFUNDED`, gravar auditoria `PAYMENT_REFUNDED` ou `PAYMENT_CHARGED_BACK` e chamar `PlanAccessService.revokePaidPlan(userId)`, desde que o `Payment` estivesse `CONFIRMED` e o usuário não tenha outro `Payment` `CONFIRMED` mais recente. `revokePaidPlan` SHALL reverter a assinatura para o plano FREE ativo, ou para `CANCELED` se esse plano não existir.

#### Scenario: Reembolso de pagamento confirmado
- **WHEN** chega o status real `refunded` para um pagamento `CONFIRMED` do usuário U
- **THEN** o `Payment` vira `REFUNDED`, a assinatura de U passa ao plano FREE sem `expiresAt`, e a auditoria `PAYMENT_REFUNDED` é gravada

#### Scenario: Chargeback
- **WHEN** chega o status real `charged_back` para um pagamento `CONFIRMED`
- **THEN** o `Payment` vira `REFUNDED`, a assinatura é revogada e a auditoria é `PAYMENT_CHARGED_BACK`

#### Scenario: Renovação mais recente preserva o plano
- **WHEN** o pagamento reembolsado é antigo e o usuário tem outro `Payment` `CONFIRMED` criado depois
- **THEN** o `Payment` antigo vira `REFUNDED`, mas `revokePaidPlan` não é chamado

#### Scenario: Reembolso de pagamento que nunca foi confirmado
- **WHEN** chega `refunded` para um id sem `Payment` `CONFIRMED`
- **THEN** nenhuma assinatura é alterada e o evento é gravado

#### Scenario: Sem plano FREE cadastrado
- **WHEN** `revokePaidPlan` roda e não há plano FREE ativo
- **THEN** a assinatura fica com `status = 'CANCELED'`

#### Scenario: Reembolso entregue duas vezes
- **WHEN** a notificação de `refunded` do mesmo pagamento é entregue duas vezes
- **THEN** a revogação e a auditoria ocorrem uma única vez

### Requirement: Assinatura com timestamp fora da janela é recusada
`verifyMercadoPagoSignature` SHALL retornar `false` quando o `ts` do `x-signature` diferir do relógio do servidor em mais de 600 segundos, para o passado ou para o futuro, mesmo com HMAC válido, e quando `ts` não for numérico. O HMAC continua sendo calculado sobre `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` e comparado com `timingSafeEqual`.

#### Scenario: Assinatura válida e recente
- **WHEN** o HMAC é válido e o `ts` é o instante atual
- **THEN** retorna `true`

#### Scenario: Assinatura válida mas antiga
- **WHEN** o HMAC é válido e o `ts` tem 11 minutos
- **THEN** retorna `false`, e `handleMercadoPagoWebhook` responde `401` sem consultar a API nem o banco

#### Scenario: Timestamp no futuro
- **WHEN** o HMAC é válido e o `ts` está 11 minutos à frente
- **THEN** retorna `false`

#### Scenario: Timestamp não numérico
- **WHEN** o `x-signature` traz `ts=abc`
- **THEN** retorna `false` sem lançar exceção

#### Scenario: Unidade do timestamp
- **WHEN** o `ts` vem em milissegundos (13 dígitos) ou em segundos (10 dígitos), ambos do instante atual
- **THEN** ambos são aceitos (a unidade real é confirmada na tarefa 1.1)

### Requirement: Regras atuais do webhook são preservadas
O sistema SHALL continuar respondendo `503` sem `MERCADOPAGO_WEBHOOK_SECRET`, `401` para assinatura inválida antes de qualquer acesso a banco ou API, e SHALL continuar tomando o status e o valor da API do Mercado Pago, nunca do corpo do webhook.

#### Scenario: Segredo ausente
- **WHEN** `MERCADOPAGO_WEBHOOK_SECRET` não está configurado
- **THEN** `ServiceUnavailableException`, sem verificar assinatura

#### Scenario: Assinatura inválida
- **WHEN** o HMAC não confere
- **THEN** `UnauthorizedException`, sem tocar no banco nem chamar `fetch`
