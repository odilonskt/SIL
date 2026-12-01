## Why

A issue #313 pede os e-mails transacionais de cobrança: pagamento aprovado (com recibo), pagamento recusado/pendente,
assinatura prestes a vencer/vencida, cancelamento confirmado e mudança de plano. Hoje nenhum existe: verificado em
`packages/backend/src/modules/payments/payments.service.ts` — `handleMercadoPagoWebhook` (linhas 48-80) e
`handleStripeWebhook` (linhas 160-183) só ativam a assinatura (`activateSubscriptionFromPayment`/
`activateSubscriptionFromNormalizedEvent`) e gravam `AuditLog`; nenhum dos dois chama `MailService`. Não existe
`sendPaymentApprovedEmail` nem equivalente em `shared/mail/mail.service.ts` (os 9 métodos atuais são auth/support/
legal/status/telegram). O usuário que paga, falha o pagamento ou perde o acesso não recebe nenhum aviso.

#313 lista três dependências: #164 (camada de envio), #165 (templates em 7 idiomas) e #166 (categorias e
consentimento). Das três, só #164 bloqueia de fato este change — as outras duas são deliberadamente adiadas abaixo,
pelo mesmo raciocínio que `add-stripe-payment-provider` usou para a moeda pendente de #100 e que
`unify-email-sending-layer` usou para o provedor pendente de #161: a decisão não construída vira um adiamento
explícito, não um bloqueio nem uma suposição.

### Por que #164 bloqueia e #165/#166 não

- **#164 (camada de envio) é dependência real e dura.** `unify-email-sending-layer` (QA aprovado, ainda não mesclado
  em `main`, branch `feat/unify-email-sending-layer`) é o que cria `MailService.enqueue`/`EmailOutboundQueueService`,
  o `jobId` determinístico, a fila BullMQ `email-outbound` e a distinção `flow: 'transactional' | 'marketing'`. Sem
  isso mesclado, não há camada para enfileirar os e-mails de cobrança. Este change só começa a ser implementado
  depois de `unify-email-sending-layer` estar em `main`.
- **#165 (templates em 7 idiomas) NÃO bloqueia.** Não existe hoje nenhuma infraestrutura de i18n para e-mail — os 9
  e-mails atuais de `MailService` são strings em português fixas (confirmado lendo `mail.service.ts`); `User` não
  tem campo de idioma (`prisma/schema.prisma` sem `locale`, confirmado por #165 mesmo). Os e-mails de cobrança deste
  change seguem o mesmo padrão: português fixo (pt-BR), sem regressão em relação ao que já existe. Quando #165
  entregar `User.locale` e o sistema de templates por idioma, uma change futura migra estes textos para esse sistema
  sem redesenhar o disparo (o `emailType` que este change cria já é a chave que #165 precisa para escolher o
  template certo).
- **#166 (categorias/consentimento) NÃO bloqueia.** A própria seção "Regras" de #313 declara: "Transacional não
  depende de marketing opt-in". Todos os cinco e-mails deste change são transacionais por definição — decorrem
  diretamente de uma ação que o próprio usuário fez (pagou, o pagamento falhou, a assinatura dele vai vencer/venceu,
  o plano pago dele foi revogado, o plano dele mudou), nunca de intenção de engajamento ou oferta. Não existe cenário
  em que um desses e-mails deveria respeitar preferência de categoria ou exigir consentimento; o sistema de
  `EmailPreference`/`consentedAt`/`EmailPolicyService.canSend` de #166 continua genuinamente desnecessário para este
  escopo. Para não precisar redesenhar quando #166 chegar, cada e-mail carrega `flow: 'transactional'` (já suportado
  por #164) e um `emailType` próprio (`billing.payment-approved`, etc.) — exatamente o par de campos que um futuro
  `EmailPolicyService.canSend(userId, category)` usaria para mapear `emailType -> categoria BILLING` sem mudar o
  disparo.

### Dois gaps reais encontrados na leitura do código (não vêm de #164/#165/#166)

- **Pagamento recusado só existe no Mercado Pago hoje.** `StripeProvider.parseWebhookEvent`
  (`providers/stripe.provider.ts:87-106`) só distingue `CONFIRMED` de `IGNORED` — uma sessão de checkout expirada ou
  recusada vira `IGNORED` sem nenhum dado sobre o motivo, igual a qualquer evento não tratado. Não há, hoje, como
  disparar "pagamento recusado" a partir do webhook da Stripe sem inventar um status que o adapter não entrega. Este
  change cobre apenas o caminho do Mercado Pago (`fetchRealPayment` retorna `status: 'rejected'`/`'cancelled'` com
  dado real); o caminho Stripe fica registrado como fora de escopo (ver abaixo), não implementado por engano.
- **Não existe endpoint de cancelamento de assinatura.** Busquei em todo o backend e frontend
  (`grep -rln "cancelSubscription|cancelar assinatura|cancel-subscription"`) e não há nenhum fluxo de autocancelamento
  pelo usuário — `PaymentsController` só tem `listPlans`, `getMySubscription`, `createCheckout` e os dois webhooks.
  O único evento server-side que hoje revoga um plano pago é o reembolso/chargeback que a change
  `fix-payment-webhook-idempotency` (aberta, ainda não implementada) está adicionando via um novo
  `PlanAccessService.revokePaidPlan`. Por isso, "cancelamento confirmado" neste change cobre apenas essa revogação
  involuntária (estorno/chargeback); não existe, ainda, um cancelamento voluntário para confirmar. Quando um endpoint
  de autocancelamento for construído (fora desta issue), ele reusa o mesmo `emailType`
  (`billing.subscription-canceled`) chamando o mesmo ponto de disparo.

## What Changes

- Cinco novos tipos de e-mail no `MailService` (reaproveitando `EmailOutboundQueueService.enqueue` de #164, sem
  inventar fila/transporte novo):
  - `billing.payment-approved` — pagamento aprovado, com recibo (valor, plano, data, forma de pagamento quando
    disponível) e agradecimento. Disparado a partir de `activateSubscriptionFromPayment` (Mercado Pago) e
    `activateSubscriptionFromNormalizedEvent` (Stripe), depois que `Payment` é gravado `CONFIRMED` — mesmo ponto nos
    dois caminhos.
  - `billing.payment-failed` — pagamento recusado ou pendente, com o que fazer (tentar de novo / verificar forma de
    pagamento) e **sem nenhum dado de cartão** (nenhum dos dois providers expõe número, bandeira ou CVV ao backend
    hoje — `MercadoPagoPayment`/`NormalizedPaymentEvent` só trazem `id`, `status`, `transaction_amount`,
    `external_reference`; nada é inventado). Disparado só pelo caminho Mercado Pago (`status === 'rejected'` ou
    `'cancelled'` vindo de `fetchRealPayment`), pelo gap descrito acima.
  - `billing.subscription-expiring` — assinatura prestes a vencer, N dias antes de `Subscription.expiresAt`.
    Disparado por um novo job BullMQ diário (não existe hoje nenhum mecanismo de verificação de expiração — ver
    `design.md`).
  - `billing.subscription-expired` — assinatura vencida, disparado pelo mesmo job quando `expiresAt` já passou.
  - `billing.plan-changed` — mudança de plano confirmada (plano antigo -> novo, com datas), disparado no mesmo ponto
    de `billing.payment-approved` quando a assinatura já existia com um `planId` diferente do novo (distinção de
    "troca de plano" vs. "primeira assinatura"/"renovação do mesmo plano" feita comparando o `planId` anterior
    consultado antes do `upsert`).
  - `billing.subscription-canceled` — cancelamento confirmado, disparado quando `PlanAccessService.revokePaidPlan`
    roda (reembolso/chargeback, de `fix-payment-webhook-idempotency`) — ver gap acima.
- **Dados sempre do servidor.** Nenhum valor, nome de plano ou data vem do corpo do webhook ou de qualquer input do
  cliente: tudo lido de `Payment`/`Subscription`/`Plan` já persistidos (mesma regra que `PaymentsService` já segue
  para ativar o plano — "a verdade vem da API do Mercado Pago/Stripe", nunca do webhook).
- **Idempotência reaproveita o esquema de `jobId` de #164**, sem mecanismo novo: `jobId` determinístico por
  `emailType` + identificador estável (`Payment.id`/`externalReference` para os e-mails de pagamento, `userId` +
  data ISO de `expiresAt` para os de expiração) — ver `design.md` para a tabela completa. Cobre diretamente o cenário
  de aceite de #313 ("webhook approved processado uma vez -> 1 recibo; reenvio do webhook não duplica, relação com
  #284"): como a chave usa `Payment.id`/`externalReference` (estável por pagamento, não por entrega de webhook), um
  reenvio do mesmo webhook — idempotente ou não na camada de `WebhookEvent` — nunca produz um segundo `jobId`
  diferente para o mesmo pagamento.
- **Locale pt-BR fixo** (ver "Por que #165 não bloqueia" acima) e **sem checagem de consentimento** (ver "Por que
  #166 não bloqueia" acima) — ambos adiamentos explícitos, não lacunas escondidas.

### Fora de escopo (explícito)

- **#314** (e-mails de vendas/conversão do canal do usuário) — issue e spec separadas.
- **i18n dos e-mails (#165)** — textos ficam só em pt-BR; `emailType` já fica pronto para #165 reusar.
- **Sistema completo de categorias/preferências/descadastro (#166)** — desnecessário aqui por serem todos
  transacionais; `flow: 'transactional'` + `emailType` ficam prontos para quando #166 existir.
- **Pagamento recusado via Stripe** — `StripeProvider` não distingue motivo de recusa hoje; não é inventado.
  Registrado como gap para uma change futura quando/se o produto decidir expor isso no adapter Stripe.
- **Endpoint de autocancelamento de assinatura** — não existe hoje; "cancelamento confirmado" cobre só a revogação
  involuntária por reembolso/chargeback. Construir o cancelamento voluntário é outra issue.
- **Transição automática de `Subscription.status` para `EXPIRED`** — `PlanAccessService.isSubscriptionValid` já
  trata expiração comparando `expiresAt` diretamente (`plan-access.service.ts`), independente do `status` gravado;
  mudar o `status` é decisão de negócio fora do escopo de um change de e-mail. O job novo deste change só lê
  `Subscription` para decidir quem notificar — nunca escreve nela.
- **Adapter de provedor de e-mail com API oficial (#161)**, **fila/retry/idempotência genéricos (#164)** — já
  resolvidos por `unify-email-sending-layer`, só reaproveitados aqui.

## Capabilities

### New Capabilities
- `billing-emails`: cinco tipos de e-mail transacional de cobrança (aprovado/recibo, recusado, vencendo, vencida,
  mudança de plano, cancelamento por revogação), disparados a partir dos pontos existentes de `PaymentsService` e de
  um novo job diário de verificação de expiração, usando a fila/idempotência de `unify-email-sending-layer` e sem
  depender de i18n nem de consentimento.

### Modified Capabilities
(nenhuma — `openspec/specs/` não tem capability de e-mail ou de pagamentos hoje.)

## Impact

- **Dependência dura**: `unify-email-sending-layer` (change em `/home/odilon/SIL/wt-email-layer`, branch
  `feat/unify-email-sending-layer`) precisa estar mesclado em `main` antes da implementação começar — este change
  usa `MailService`/`EmailOutboundQueueService`/`EmailJobData` exatamente como aquele change os deixa.
- **Dependência leve (não bloqueante)**: `fix-payment-webhook-idempotency` (aberta, não implementada) adiciona
  `PlanAccessService.revokePaidPlan` e o tratamento de `refunded`/`charged_back` — é o gancho de
  `billing.subscription-canceled`. Enquanto não existir, esse um e-mail específico não tem onde disparar; os outros
  quatro (`payment-approved`, `payment-failed`, `subscription-expiring`, `subscription-expired`, `plan-changed`) não
  dependem dela e podem ser implementados e mesclados antes.
- **Arquivos**: `packages/backend/src/modules/payments/payments.service.ts` (chamadas novas a `MailService` nos dois
  pontos de ativação e no ponto de revogação, sem mudar a lógica de ativação em si);
  `packages/backend/src/modules/shared/mail/mail.service.ts` (5 métodos novos `sendPaymentApprovedEmail`,
  `sendPaymentFailedEmail`, `sendSubscriptionExpiringEmail`, `sendSubscriptionExpiredEmail`,
  `sendSubscriptionCanceledEmail`, `sendPlanChangedEmail` — 6 métodos para 5 "tipos" de #313, porque
  aprovação e mudança de plano usam o mesmo gatilho mas corpos diferentes); extensão do union `EmailType` de #164
  com os seis `emailType` novos; novo módulo `packages/backend/src/modules/payments/billing-email-scheduler/` (ou
  dentro de `payments/`, a confirmar na implementação) com o job BullMQ diário de expiração, seguindo o padrão de
  `data-retention.module.ts` (`queue.upsertJobScheduler`).
- **Env**: nova variável `BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS` em `config/env.schema.ts`
  (`z.coerce.number().int().positive().default(3)`) — ver `design.md` para a justificativa do padrão.
- **Sem migration**: nenhum campo novo em `schema.prisma`; tudo lido de `Payment`/`Subscription`/`Plan` como já
  existem.
