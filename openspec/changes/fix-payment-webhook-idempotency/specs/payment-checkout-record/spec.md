## ADDED Requirements

### Requirement: O checkout cria o Payment PENDING com o IP de origem
`PaymentsService.createCheckout` SHALL criar, antes de chamar o provedor, um `Payment` `PENDING` com `userId` do usuário autenticado, o valor cobrado, `externalReference = "pending:<Payment.id>"` e `ipAddress` igual a `req.ip` (já resolvido por `TRUST_PROXY_HOPS`, nunca `X-Forwarded-For` cru). O IP SHALL NOT ser lido de webhooks. Sem IP disponível, `ipAddress` SHALL ser `null`. Se o provedor recusar o checkout, o `Payment` SHALL virar `FAILED`.

#### Scenario: IP gravado no checkout
- **WHEN** o usuário autenticado inicia o checkout e `req.ip` é `203.0.113.7`
- **THEN** existe um `Payment` `PENDING` do usuário com `ipAddress = "203.0.113.7"`

#### Scenario: Provedor recusa o checkout
- **WHEN** `provider.createCheckout` lança erro
- **THEN** o `Payment` criado vira `FAILED` e o erro sobe

#### Scenario: Plano inexistente
- **WHEN** o plano não existe ou está inativo
- **THEN** nenhum `Payment` é criado

### Requirement: `Payment.id` é o número da transação, estável do checkout ao recibo
O sistema SHALL tratar `Payment.id` como o identificador da transação exibido ao usuário, devolvido como `transactionId` na resposta do checkout e como `id` na lista de pagamentos de `GET /payments/me`. `Payment.externalReference` SHALL ser tratado apenas como correlação com o provedor (muda de `pending:<id>` para o id do provedor na confirmação) e SHALL NOT ser exibido como número da transação. O `external_reference` enviado ao provedor SHALL ser `<userId>:<planId>:<Payment.id>`, e `parseExternalReference` SHALL aceitar 2 segmentos (checkouts anteriores) ou 3.

#### Scenario: Resposta do checkout
- **WHEN** o checkout é criado
- **THEN** a resposta traz `checkoutUrl` e `transactionId` igual ao `Payment.id`, e o provedor recebe `<userId>:<planId>:<Payment.id>`

#### Scenario: Confirmação promove a linha do checkout
- **WHEN** chega `approved` com `external_reference` de 3 segmentos e existe `Payment` `PENDING` do mesmo usuário com aquele id
- **THEN** a mesma linha vira `CONFIRMED` (mesmo `id`, `ipAddress` preservado, `externalReference` passa a ser o id do provedor) e nenhuma linha nova é criada

#### Scenario: Terceiro segmento de outro usuário
- **WHEN** o 3º segmento aponta para um `Payment` de outro usuário
- **THEN** essa linha não é alterada, o plano NÃO é ativado e o evento fica `PROCESSED` sem efeito com `AuditLog` `PAYMENT_UNMATCHED_REFERENCE` (revisado pela auditoria de segurança do PR #379)

#### Scenario: O PENDING do checkout é obrigatório para ativar (Mercado Pago)
- **WHEN** chega `approved` e não existe `Payment` `PENDING` do provedor `mercadopago` com o id do 3º segmento, o `userId` do 1º e o `planId` do 2º segmento (inclui: 3º segmento ausente, id inexistente, outro usuário, outro plano, `planId` nulo, linha já `FAILED`, ou já existe linha local com o id do provedor em estado não `CONFIRMED`/`REFUNDED`)
- **THEN** nada é ativado nem criado; evento `PROCESSED` sem efeito e `AuditLog` `PAYMENT_UNMATCHED_REFERENCE` (a reconciliação diária sinaliza como `MISSING_LOCAL`)

#### Scenario: Referência antiga de 2 segmentos
- **WHEN** chega `approved` com `external_reference` `<userId>:<planId>` (checkout anterior a esta mudança)
- **THEN** NÃO ativa mais: fica auditada como `PAYMENT_UNMATCHED_REFERENCE` para tratamento manual. `parseExternalReference` continua aceitando 2 segmentos (Stripe e reconciliação), mas a ativação do Mercado Pago exige o 3º

#### Scenario: Segundo pagamento aprovado sobre a mesma preferência
- **WHEN** a mesma preferência recebe um segundo pagamento `approved` (outro id do provedor) depois de o PENDING já ter sido consumido
- **THEN** não ativa de novo (evita estender a assinatura por cobrança duplicada); fica auditado para estorno manual

### Requirement: `Payment.planId` liga o checkout ao plano
O checkout SHALL gravar `Payment.planId` (coluna opcional, sem FK, migration `20261107050000_payment_checkout_plan_id`, expand-only) e o webhook SHALL conferi-lo contra o 2º segmento do `external_reference`. Linhas sem `planId` (anteriores à coluna) falham fechado: não casam.

#### Scenario: Plano divergente
- **WHEN** o `planId` gravado no PENDING difere do 2º segmento do `external_reference`
- **THEN** não ativa e audita `PAYMENT_UNMATCHED_REFERENCE`
