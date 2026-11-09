## ADDED Requirements

### Requirement: WebhookEvent registra status, tentativas e erro, só com ids e status
O sistema SHALL gravar o `WebhookEvent` do Mercado Pago com `status = RECEIVED` e `attempts = 1` antes de aplicar os efeitos, SHALL incrementar `attempts` a cada nova entrega do mesmo evento, SHALL marcá-lo `PROCESSED` (com `processedAt`) na transação dos efeitos e `FAILED` (com `lastError` de no máximo 500 caracteres, sem stack nem payload) quando o processamento lançar. O evento SHALL NOT guardar o corpo bruto da notificação nem dados do pagador.

#### Scenario: Falha deixa rastro
- **WHEN** a ativação lança erro no meio do processamento
- **THEN** o evento fica `FAILED` com `lastError` preenchido e `processedAt` nulo, e o erro sobe

#### Scenario: Reentrega depois da falha
- **WHEN** o provedor reentrega a notificação de um evento `FAILED`
- **THEN** o evento é reprocessado, vira `PROCESSED` com `attempts = 2` e `lastError` nulo, sem duplicar efeitos

#### Scenario: Só ids e status
- **WHEN** o pagamento do provedor traz dados do pagador (ex.: e-mail)
- **THEN** nada disso aparece em nenhuma coluna de `WebhookEvent`

#### Scenario: Falha ao marcar FAILED não esconde o erro original
- **WHEN** a atualização para `FAILED` também lança
- **THEN** o erro original do processamento é o que sobe

### Requirement: ADMIN reprocessa evento FAILED sem duplicar efeitos
`POST /payments/webhook-events/:id/reprocess` SHALL exigir papel `ADMIN` no servidor (`RolesGuard`), aceitar só `:id` UUID, reprocessar apenas eventos do Mercado Pago com status `FAILED` reconsultando o estado real do pagamento, e gravar auditoria `WEBHOOK_EVENT_REPROCESSED` com o `userId` do admin autenticado. Evento inexistente SHALL responder 404; evento que não esteja `FAILED` ou seja de outro provedor SHALL responder 400.

#### Scenario: Reprocessamento bem-sucedido
- **WHEN** um ADMIN reprocessa um evento `FAILED` cujo pagamento está `approved`
- **THEN** o plano é ativado uma vez, o evento vira `PROCESSED` com `attempts` incrementado e a auditoria é gravada

#### Scenario: Reprocessar de novo
- **WHEN** o mesmo evento, já `PROCESSED`, é reprocessado outra vez
- **THEN** responde 400 e nenhum efeito é repetido

#### Scenario: Falha persistente
- **WHEN** o reprocessamento falha de novo
- **THEN** o evento segue `FAILED` com o novo `lastError` e o erro sobe

#### Scenario: Estado real mudou
- **WHEN** o evento `"<id>:approved"` está `FAILED` mas o pagamento agora está `refunded`
- **THEN** o evento antigo vira `IGNORED` e o evento `"<id>:refunded"` é processado

#### Scenario: Papel insuficiente
- **WHEN** um usuário sem papel `ADMIN` chama a rota
- **THEN** o `RolesGuard` recusa e o serviço não é chamado

### Requirement: Reconciliação diária compara Payment local com o provedor e só registra
O sistema SHALL executar diariamente (job BullMQ) uma reconciliação que lista, pela API oficial do Mercado Pago, os pagamentos dos últimos `RECONCILE_DAYS` dias (padrão 3) e SHALL registrar `AuditLog` `PAYMENT_RECONCILIATION_MISSING_LOCAL` (aprovado sem `Payment`), `PAYMENT_RECONCILIATION_STATUS_MISMATCH` (status divergente, inclusive estornado no provedor e `CONFIRMED` localmente) e `PAYMENT_RECONCILIATION_AMOUNT_MISMATCH` (valor divergente), e notificar os `ADMIN` ativos com ids e tipos. A reconciliação SHALL NOT criar, alterar ou revogar `Payment`, assinatura ou plano.

#### Scenario: Pagamento aprovado sem Payment local
- **WHEN** o provedor lista um pagamento `approved` do sistema sem `Payment` local (nem linha `PENDING` do checkout)
- **THEN** grava `PAYMENT_RECONCILIATION_MISSING_LOCAL` com o id do provedor e notifica cada ADMIN

#### Scenario: Webhook perdido com Payment PENDING
- **WHEN** o provedor lista `approved` e só existe o `Payment` `PENDING` do checkout (3º segmento)
- **THEN** o achado é `STATUS_MISMATCH`

#### Scenario: Estornado no provedor e CONFIRMED aqui
- **WHEN** o provedor lista `refunded` ou `charged_back` e o `Payment` local está `CONFIRMED`
- **THEN** grava `STATUS_MISMATCH`; com o `Payment` já `REFUNDED`, não grava nada

#### Scenario: Valor divergente
- **WHEN** o `Payment` local `CONFIRMED` tem valor diferente do provedor (tolerância de meio centavo)
- **THEN** grava `AMOUNT_MISMATCH`

#### Scenario: Idempotência da reconciliação
- **WHEN** a mesma divergência já foi registrada em execução anterior
- **THEN** não duplica o registro nem renotifica

#### Scenario: Webhook ainda em trânsito
- **WHEN** o pagamento do provedor foi atualizado há menos de 30 minutos
- **THEN** ele não é verificado nesta execução

#### Scenario: Cobrança que não é deste sistema
- **WHEN** o `external_reference` não segue `<userId>:<planId>[:<id>]`
- **THEN** o pagamento é ignorado

#### Scenario: Notificação sem dado pessoal
- **WHEN** a notificação aos ADMIN é criada
- **THEN** a mensagem traz só ids do provedor e o tipo da divergência

#### Scenario: Sem correção automática
- **WHEN** há divergência de qualquer tipo
- **THEN** nenhuma escrita em `Payment`, `Subscription` ou `Plan` ocorre

### Requirement: A reconciliação é configurável e só agenda com credencial
`RECONCILE_DAYS` SHALL ser declarada em `env.schema.ts` (inteiro de 1 a 30, padrão 3). O agendador SHALL ser registrado de forma idempotente (id fixo) e SHALL NOT ser registrado sem `MERCADOPAGO_ACCESS_TOKEN`.

#### Scenario: Janela configurável
- **WHEN** `RECONCILE_DAYS = 7`
- **THEN** a busca no provedor começa 7 dias antes do instante da execução

#### Scenario: Sem token do Mercado Pago
- **WHEN** `MERCADOPAGO_ACCESS_TOKEN` não está configurado
- **THEN** o módulo registra um aviso e não agenda o job
