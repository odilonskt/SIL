## ADDED Requirements

### Requirement: Id por pagamento do checkout ao recibo
O sistema SHALL usar `Payment.id` como id do pagamento: enviá-lo em `client_reference_id` e `metadata.payment_id` da
Checkout Session, usá-lo na `Idempotency-Key` da criação da sessão, e exibi-lo em `GET /payments/me/history`.

#### Scenario: Sessão criada com o id do pagamento
- **WHEN** um checkout Stripe é criado
- **THEN** a sessão tem `client_reference_id` e `metadata.payment_id` iguais ao `Payment.id` e a chamada usa
  `Idempotency-Key` derivada dele

#### Scenario: Repetição da criação não duplica sessão
- **WHEN** a chamada `sessions.create` é reenviada para o mesmo `Payment.id` (ex.: timeout)
- **THEN** a Stripe devolve a mesma sessão e nenhum segundo `Payment` é criado

#### Scenario: Histórico só do dono
- **WHEN** um usuário lista seu histórico
- **THEN** recebe apenas seus pagamentos, cada um com `id`, `currency`, valor e status

### Requirement: Checkout com prazo e expiração
A Checkout Session SHALL ser criada com `expires_at` (padrão 30 min, configurável entre 30 min e 24 h), o
`Payment.expiresAt` SHALL refletir esse instante, e pagamentos `PENDING` vencidos SHALL virar `EXPIRED`.

#### Scenario: Prazo gravado
- **WHEN** o checkout é criado
- **THEN** `Payment.expiresAt` é igual ao `expires_at` enviado à Stripe

#### Scenario: Job expira pendente vencido
- **WHEN** o job roda e há `Payment` `PENDING` com `expiresAt` no passado
- **THEN** ele passa a `EXPIRED`; pagamentos `CONFIRMED`, sem `expiresAt` ou ainda no prazo não mudam

#### Scenario: Evento de sessão expirada
- **WHEN** chega `checkout.session.expired` válido de um `Payment` `PENDING`
- **THEN** ele passa a `EXPIRED` sem alterar assinatura

#### Scenario: Pagamento tardio vence a expiração
- **WHEN** um `Payment` `EXPIRED` recebe confirmação válida de pagamento
- **THEN** ele passa a `CONFIRMED` e a assinatura é ativada

### Requirement: Moeda e valor exato por pagamento
Cada `Payment` SHALL guardar `currency` (ISO 4217 minúsculo) e `amountInMinor` (inteiro na menor unidade da moeda),
respeitando moedas com 0 ou 3 casas decimais.

#### Scenario: Pagamento em dólar
- **WHEN** um checkout USD de plano com preço 1990 é criado
- **THEN** o `Payment` tem `currency = "usd"` e `amountInMinor = 1990`

#### Scenario: Moeda sem casas decimais
- **WHEN** o checkout é em `jpy` com preço 3000
- **THEN** `unit_amount` enviado é 3000 e `amountInMinor` é 3000 (sem divisão por 100)

### Requirement: Preço por moeda e moedas habilitadas
O preço de checkout Stripe SHALL vir de `PlanPrice(planId, currency, amountMinor)` e só para moedas listadas em
`STRIPE_ENABLED_CURRENCIES`; o sistema SHALL NOT converter câmbio.

#### Scenario: Moeda habilitada com preço
- **WHEN** o checkout pede `eur` e existe `PlanPrice` para o plano em `eur`
- **THEN** cobra `PlanPrice.amountMinor` (com desconto de indicação aplicável)

#### Scenario: Moeda desabilitada ou sem preço
- **WHEN** a moeda não está habilitada ou o plano não tem `PlanPrice` nela
- **THEN** responde `400` sem criar `Payment` nem chamar a Stripe

#### Scenario: Mercado Pago inalterado
- **WHEN** o checkout usa `provider: "mercadopago"`
- **THEN** continua cobrando só em BRL, com `Payment.currency = "brl"`

### Requirement: Eventos Stripe tratados
O webhook SHALL tratar `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
`checkout.session.async_payment_failed`, `checkout.session.expired`, `payment_intent.payment_failed`,
`charge.refunded` e `charge.dispute.created`; outros tipos SHALL ser ignorados com `200`.

#### Scenario: Pagamento assíncrono pendente
- **WHEN** `checkout.session.completed` chega com `payment_status = "unpaid"`
- **THEN** nada é ativado; só `async_payment_succeeded` confirma

#### Scenario: Pagamento assíncrono falha
- **WHEN** chega `checkout.session.async_payment_failed` ou `payment_intent.payment_failed`
- **THEN** o `Payment` `PENDING` vira `FAILED` e nenhuma assinatura é ativada nem revogada

#### Scenario: Reembolso total
- **WHEN** chega `charge.refunded` total de um `Payment` `CONFIRMED`
- **THEN** o `Payment` vira `REFUNDED` e o plano pago é revogado pela mesma regra de `applyReversedPayment`
  (inclusive a checagem de pagamento confirmado mais recente)

#### Scenario: Reembolso parcial
- **WHEN** chega `charge.refunded` parcial
- **THEN** nada é revogado e fica um `AuditLog`

#### Scenario: Disputa aberta
- **WHEN** chega `charge.dispute.created` de um `Payment` `CONFIRMED`
- **THEN** o `Payment` vira `REFUNDED` com auditoria `PAYMENT_CHARGED_BACK` e o plano é revogado

#### Scenario: Evento fora de ordem
- **WHEN** `charge.refunded` chega antes de o `Payment` estar `CONFIRMED`
- **THEN** o `WebhookEvent` fica `FAILED` e a resposta é de erro para a Stripe reentregar depois

### Requirement: Valor e moeda validados contra o Payment gravado
Antes de ativar assinatura, o sistema SHALL comparar `amountInMinor` e `currency` do evento com o `Payment` local e
SHALL NOT confiar em valores do payload.

#### Scenario: Valor divergente
- **WHEN** o evento confirmado traz valor diferente do `Payment`
- **THEN** não ativa, marca o `Payment` `FAILED`, grava `AuditLog` `PAYMENT_AMOUNT_MISMATCH` e responde `200`

#### Scenario: Moeda divergente
- **WHEN** a moeda do evento difere da gravada
- **THEN** mesmo tratamento do valor divergente

#### Scenario: Sem pagamento local
- **WHEN** o `payment_id` do evento não existe ou pertence a outro usuário que o da referência
- **THEN** grava `PAYMENT_UNMATCHED_REFERENCE` e não ativa nada

### Requirement: Idempotência e reentrega
Cada evento SHALL ser processado no máximo uma vez por `(provider, externalEventId)`; o `WebhookEvent` SHALL ser
gravado como `RECEIVED` antes dos efeitos.

#### Scenario: Reentrega do mesmo evento
- **WHEN** a Stripe reenvia um evento já `PROCESSED`
- **THEN** responde `200` com `duplicate: true` sem repetir efeitos

#### Scenario: Falha no meio do processamento
- **WHEN** o efeito falha após o `RECEIVED`
- **THEN** o evento fica `FAILED` com erro truncado (sem payload) e a reentrega o reprocessa

### Requirement: Sem trava de modo teste
O sistema SHALL aceitar chaves `sk_test_*` e `sk_live_*` sem diferença de comportamento e SHALL NOT mencionar
restrição a modo de teste no código nem na documentação.

#### Scenario: Chave live
- **WHEN** `STRIPE_SECRET_KEY` começa com `sk_live_`
- **THEN** checkout e webhook funcionam normalmente e o boot loga apenas que o modo é live, sem o valor da chave

### Requirement: Variáveis Stripe validadas no boot
`env.schema.ts` SHALL validar `STRIPE_SECRET_KEY` (`sk_test_`/`sk_live_`), `STRIPE_WEBHOOK_SECRET` (`whsec_`),
`STRIPE_CHECKOUT_TTL_MINUTES`, `STRIPE_ENABLED_CURRENCIES`, `STRIPE_TAX_ENABLED` e
`STRIPE_WEBHOOK_TOLERANCE_SECONDS`, e `.env.example` e `docs/ENVIRONMENT_VARIABLES.md` SHALL listá-las.

#### Scenario: Aplicação sobe sem Stripe
- **WHEN** nenhuma variável Stripe está definida
- **THEN** o boot funciona e checkout Stripe responde `503`

#### Scenario: Produção sem segredo de webhook
- **WHEN** `NODE_ENV=production`, há `STRIPE_SECRET_KEY` e falta `STRIPE_WEBHOOK_SECRET`
- **THEN** o boot falha com mensagem clara

#### Scenario: Valor malformado
- **WHEN** `STRIPE_SECRET_KEY` não começa com `sk_test_` nem `sk_live_`, ou o TTL está fora de 30..1440
- **THEN** o boot falha

### Requirement: Webhook endurecido
A rota `POST /payments/webhooks/stripe` SHALL exigir assinatura válida dentro da tolerância de timestamp, limitar o
tamanho do corpo e NOT registrar payload nem dados pessoais.

#### Scenario: Assinatura inválida ou ausente
- **WHEN** o header falta ou a assinatura não confere
- **THEN** responde `400`/`401` sem ler banco nem gravar `WebhookEvent`

#### Scenario: Timestamp fora da tolerância
- **WHEN** a assinatura é válida mas o timestamp excede `STRIPE_WEBHOOK_TOLERANCE_SECONDS`
- **THEN** o evento é rejeitado como assinatura inválida

#### Scenario: Corpo grande demais
- **WHEN** o corpo excede o limite da rota
- **THEN** responde `413` antes de verificar a assinatura

#### Scenario: Logs sem payload
- **WHEN** qualquer evento é processado ou falha
- **THEN** logs e `WebhookEvent.lastError` contêm no máximo `event.id` e `type`
