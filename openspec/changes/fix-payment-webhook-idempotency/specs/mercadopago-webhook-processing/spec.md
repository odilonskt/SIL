## ADDED Requirements

### Requirement: Só estados terminais gravam o evento, com idempotência por pagamento e status
`PaymentsService.handleMercadoPagoWebhook` SHALL consultar o status real na API do Mercado Pago e, somente para um status terminal (`approved`, `refunded` ou `charged_back`), registrar o `WebhookEvent` com `externalEventId = "<payment id>:<status>"` antes dos efeitos e marcá-lo `PROCESSED` na mesma transação dos efeitos. Status não terminais SHALL responder `200` sem gravar evento e sem efeito.

#### Scenario: Pix pendente e depois aprovado
- **WHEN** chega uma notificação para o pagamento `999` com status real `pending` e, depois, outra para o mesmo pagamento com status real `approved`
- **THEN** a primeira não grava `WebhookEvent` nem altera assinatura, e a segunda ativa o plano e deixa `WebhookEvent` `"999:approved"` com status `PROCESSED`

#### Scenario: Mesma aprovação entregue duas vezes
- **WHEN** a notificação do pagamento `999` com status real `approved` é entregue duas vezes
- **THEN** a segunda resposta é `{ received: true, duplicate: true }`, e `subscription.upsert` e `payment.upsert` rodaram uma única vez

#### Scenario: Entregas simultâneas
- **WHEN** duas entregas de `approved` do mesmo pagamento executam ao mesmo tempo
- **THEN** só uma vence o claim atômico do evento, o plano é ativado uma só vez e a outra responde `duplicate: true`

#### Scenario: Falha no meio do processamento
- **WHEN** `subscription.upsert` lança erro numa notificação `approved`
- **THEN** nenhum efeito parcial fica gravado, o evento fica `FAILED` com `lastError`, o erro sobe (500) e a reentrega seguinte é processada

#### Scenario: Corpo do webhook sugere aprovado mas a API diz rejeitado
- **WHEN** `fetchRealPayment` devolve `rejected`
- **THEN** nada é ativado e nenhum evento é gravado (o status vem sempre da API)

### Requirement: A ativação é idempotente pelo registro do pagamento
A ativação SHALL NOT alterar a assinatura quando o `Payment` com `externalReference = "<payment id>"` já estiver `CONFIRMED`.

#### Scenario: Reentrega de aprovação já confirmada
- **WHEN** chega `approved` para um pagamento cujo `Payment` já está `CONFIRMED` e o evento `"<id>:approved"` não existe
- **THEN** `startedAt` e `expiresAt` não mudam, a conversão de indicação não é refeita e o evento fica `PROCESSED`

### Requirement: Valor e moeda do pagamento devem bater com o plano
Antes de ativar, o sistema SHALL comparar `Math.round(transaction_amount * 100)` com o preço do plano (ou, para usuário indicado, o preço com desconto de indicação) e `currency_id` com `BRL`. Se algum diferir, SHALL NOT ativar nem gravar `Payment` `CONFIRMED`, SHALL gravar auditoria `PAYMENT_AMOUNT_MISMATCH` e SHALL responder `200`.

#### Scenario: Valor menor que o preço do plano
- **WHEN** o pagamento está `approved` com `transaction_amount = 1` e o plano custa `9900` centavos
- **THEN** a assinatura não é ativada, `PAYMENT_AMOUNT_MISMATCH` é gravada e a resposta é `200` com `received: true`

#### Scenario: Moeda diferente ou ausente
- **WHEN** o pagamento está `approved` com `currency_id = "USD"` (ou sem `currency_id`)
- **THEN** a assinatura não é ativada e `PAYMENT_AMOUNT_MISMATCH` é gravada

#### Scenario: Valor exato e erro de ponto flutuante
- **WHEN** `transaction_amount = 99` para `9900`, ou `19.9` para `1990`, com `BRL`
- **THEN** a assinatura é ativada

#### Scenario: Preço com desconto de indicação
- **WHEN** o usuário foi indicado e paga o preço com desconto de indicação
- **THEN** a assinatura é ativada e a conversão de indicação é registrada depois do commit

#### Scenario: Referência ou plano desconhecidos
- **WHEN** `external_reference` está ausente, malformada ou aponta para plano inexistente
- **THEN** nada é ativado, `PAYMENT_UNMATCHED_REFERENCE` é gravada e o evento fica `PROCESSED`

### Requirement: Reembolso e chargeback revogam o plano
Para um pagamento cujo status real seja `refunded` ou `charged_back`, o sistema SHALL, na mesma transação do evento, marcar o `Payment` como `REFUNDED`, gravar auditoria `PAYMENT_REFUNDED` ou `PAYMENT_CHARGED_BACK` e chamar `PlanAccessService.revokePaidPlan(userId)`, desde que o `Payment` estivesse `CONFIRMED`, o usuário não tenha outro `Payment` `CONFIRMED` mais recente e a assinatura ainda esteja no plano da `external_reference`. `revokePaidPlan` SHALL reverter a assinatura para o plano FREE ativo, ou para `CANCELED` se esse plano não existir.

#### Scenario: Reembolso de pagamento confirmado
- **WHEN** chega o status real `refunded` para um pagamento `CONFIRMED` do usuário U
- **THEN** o `Payment` vira `REFUNDED`, a assinatura de U passa ao plano FREE sem `expiresAt` e `PAYMENT_REFUNDED` é gravada

#### Scenario: Chargeback
- **WHEN** chega o status real `charged_back` para um pagamento `CONFIRMED`
- **THEN** o `Payment` vira `REFUNDED`, a assinatura é revogada e a auditoria é `PAYMENT_CHARGED_BACK`

#### Scenario: Renovação mais recente preserva o plano
- **WHEN** o pagamento reembolsado é antigo e o usuário tem outro `Payment` `CONFIRMED` criado depois
- **THEN** o `Payment` antigo vira `REFUNDED`, mas `revokePaidPlan` não é chamado

#### Scenario: Reembolso de pagamento que nunca foi confirmado
- **WHEN** chega `refunded` para um id sem `Payment` `CONFIRMED`
- **THEN** nenhuma assinatura é alterada e o evento fica `PROCESSED`

#### Scenario: Sem plano FREE cadastrado
- **WHEN** `revokePaidPlan` roda e não há plano FREE ativo
- **THEN** a assinatura fica com `status = 'CANCELED'`

#### Scenario: Reembolso entregue duas vezes
- **WHEN** a notificação de `refunded` do mesmo pagamento é entregue duas vezes
- **THEN** a revogação e a auditoria ocorrem uma única vez

### Requirement: Assinatura com timestamp inválido ou fora da janela de 24 horas é recusada
`verifyMercadoPagoSignature` SHALL retornar `false`, mesmo com HMAC válido, quando o `ts` não for numérico inteiro ou diferir do relógio do servidor em mais de 86400 segundos (passado ou futuro). O `ts` SHALL ser normalizado para segundos pela magnitude (acima de `1e12` é milissegundos). O HMAC continua calculado sobre `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` e comparado com `timingSafeEqual`. A recusa SHALL ser a mesma `UnauthorizedException` genérica da assinatura inválida, sem vazar o motivo.

#### Scenario: Assinatura válida e recente
- **WHEN** o HMAC é válido e o `ts` é o instante atual (segundos ou milissegundos)
- **THEN** retorna `true`

#### Scenario: Reentrega com 20 minutos
- **WHEN** o HMAC é válido e o `ts` tem 20 minutos (cadência de reentrega de 15 minutos do Mercado Pago)
- **THEN** retorna `true`

#### Scenario: Assinatura válida mas antiga demais
- **WHEN** o HMAC é válido e o `ts` tem mais de 24 horas (relógio simulado)
- **THEN** retorna `false`, e `handleMercadoPagoWebhook` lança `UnauthorizedException` genérica sem consultar a API nem o banco

#### Scenario: Timestamp no futuro ou não numérico
- **WHEN** o `ts` está mais de 24 horas à frente, ou é `abc`, `1.5`, `-10` ou `+10`
- **THEN** retorna `false` sem lançar exceção

### Requirement: Regras atuais do webhook são preservadas
O sistema SHALL continuar respondendo `503` sem `MERCADOPAGO_WEBHOOK_SECRET`, `401` para assinatura inválida antes de qualquer acesso a banco ou API, a rota SHALL continuar com `@SkipThrottle({ default: true, 'api-key': true })` e comparação de segredo em tempo constante, e SHALL continuar tomando o status e o valor da API do Mercado Pago, nunca do corpo do webhook.

#### Scenario: Segredo ausente
- **WHEN** `MERCADOPAGO_WEBHOOK_SECRET` não está configurado
- **THEN** `ServiceUnavailableException`, sem verificar assinatura

#### Scenario: Assinatura inválida
- **WHEN** o HMAC não confere
- **THEN** `UnauthorizedException`, sem tocar no banco nem chamar `fetch`
