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
- **THEN** essa linha não é alterada e o pagamento é registrado por `upsert` pelo id do provedor

#### Scenario: Referência antiga de 2 segmentos
- **WHEN** chega `approved` com `external_reference` `<userId>:<planId>`
- **THEN** a ativação funciona como antes (`upsert` pelo id do provedor)
