## Context

Este change constrói sobre `unify-email-sending-layer` (#164), que ainda não está em `main`
(`/home/odilon/SIL/wt-email-layer`, branch `feat/unify-email-sending-layer`, QA aprovado). Dali vem `MailService`
(fire-and-forget, nunca lança), `EmailOutboundQueueService.enqueue(data: EmailJobData)`, o `jobId` determinístico
`` `${type}:${userId ?? 'anon:' + hashRecipient(to)}:${dedupeKey}` `` e o campo `flow: 'transactional' | 'marketing'`.
As decisões abaixo são as três que esta spec precisa tomar e que #164 não cobre: (1) o esquema de `dedupeKey` por
tipo de e-mail de cobrança, (2) como e quando o job de expiração roda, e (3) o conteúdo exato do recibo dado o que os
providers de pagamento realmente expõem.

## Decisions

### 1. `dedupeKey` por tipo de e-mail (reaproveita o `jobId` de #164, sem mecanismo novo)

| `emailType`                       | `userId`\*        | `dedupeKey`                                   | Por quê |
|------------------------------------|--------------------|-----------------------------------------------|---------|
| `billing.payment-approved`         | `Payment.userId`   | `Payment.id` (ou `externalReference`)         | Um recibo por pagamento, nunca por entrega de webhook — reenvio do mesmo `data.id`/evento não gera `Payment.id` novo (ver `fix-payment-webhook-idempotency`: ativação é no-op quando o `Payment` já está `CONFIRMED`). |
| `billing.payment-failed`           | `Payment.userId` ou `reference.userId` (MP não grava `Payment` para `rejected`/`cancelled`, ver gap em `proposal.md`) | `<id do pagamento Mercado Pago>:<status>` | Mesmo pagamento pode passar por `pending` -> `rejected` -> nova tentativa com outro id; a chave inclui o status para não colidir com um futuro `approved` do mesmo id-base caso o Mercado Pago reutilize o `data.id` entre notificações (não deveria, mas a chave fica defensiva do mesmo jeito que `fix-payment-webhook-idempotency` faz para `WebhookEvent`). |
| `billing.plan-changed`             | `Subscription.userId` | `<Payment.id>:<planId antigo>:<planId novo>` | Amarra ao pagamento que causou a troca; duas trocas diferentes (mesmo usuário, pagamentos diferentes) geram chaves diferentes. |
| `billing.subscription-expiring`    | `Subscription.userId` | `<expiresAt em ISO date (YYYY-MM-DD)>`       | Estável durante toda a janela de N dias antes do vencimento (não reenvia a cada execução diária do job); muda se a assinatura for renovada (novo `expiresAt`), permitindo um novo aviso para a nova data. |
| `billing.subscription-expired`     | `Subscription.userId` | `<expiresAt em ISO date (YYYY-MM-DD)>`       | Mesma lógica do aviso prévio, data diferente (a de vencimento, não a de aviso). |
| `billing.subscription-canceled`    | `Payment.userId` (do pagamento reembolsado/chargeback) | `<Payment.id>:<'refunded'|'charged_back'>` | Um aviso por revogação; reentrega do mesmo evento de reembolso não duplica (mesma garantia que `fix-payment-webhook-idempotency` dá à própria revogação). |

\* Campo `userId` do `EmailJobData` de #164 (usado também para compor o `jobId` quando presente).

Limite aceito (herdado de #164, não resolvido aqui): o `jobId` só impede duplicata enquanto o job anterior está
pendente/ativo na fila ou dentro da janela de `removeOnComplete`/`removeOnFail`. Depois disso, o mesmo `jobId` pode
voltar a ser aceito. Para os e-mails de pagamento isso é irrelevante na prática (o evento que dispara não se repete
fora de reentrega de webhook, que acontece em minutos, não depois do `removeOnComplete` evictar o job). Para os de
expiração, like o job roda uma vez por dia com a mesma `dedupeKey` durante a janela, um reenvio só aconteceria se o
job rodasse duas vezes no mesmo dia E o primeiro job já tivesse saído do `removeOnComplete` nesse meio tempo —
aceito como risco baixo, não coberto por um ledger novo (mesma decisão que #164 tomou para o registro durável de
entrega, adiado para uma issue própria).

### 2. Job diário de verificação de expiração

Segue o padrão já existente em `packages/backend/src/modules/data-retention/data-retention.module.ts`
(`queue.upsertJobScheduler('<id>', { every: 24 * 60 * 60_000 }, { name: 'run', opts: {...} })`), não um padrão novo:

```ts
// packages/backend/src/modules/payments/billing-email-scheduler/billing-email-scheduler.module.ts
await this.queue.upsertJobScheduler(
  'billing-subscription-expiry-check-daily',
  { every: 24 * 60 * 60_000 },
  { name: 'run', opts: { attempts: 3, removeOnComplete: { count: 7 }, removeOnFail: { count: 7 } } },
);
```

O processor, a cada execução:
1. `WHERE status = 'ACTIVE' AND expiresAt BETWEEN now() AND now() + N days` -> enfileira `billing.subscription-expiring`
   para cada linha (`N` = `BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS`).
2. `WHERE status = 'ACTIVE' AND expiresAt < now() AND expiresAt >= now() - 7 days` -> enfileira
   `billing.subscription-expired` para cada linha. A janela de 7 dias para trás é só para não reconsultar/reenfileirar
   indefinidamente assinaturas vencidas há meses (o `jobId` já impede duplicata dentro da janela, mas a query fica
   mais barata limitando o universo). Sete dias é a mesma ordem de grandeza do período de retenção que #164 usa
   (`removeOnComplete`/`removeOnFail: { count: 200 }`, >> que uma execução diária); não é um requisito do spec, é um
   detalhe de implementação documentado aqui.

**`N = 3` dias por padrão** (`BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS`, `z.coerce.number().int().positive().default(3)`
em `config/env.schema.ts`). Não é uma decisão bloqueante do dono: 3 dias dá tempo de reagir a um Pix/boleto que falhou
silenciosamente sem ser tão cedo que o aviso pareça spam; o valor é configurável por env para o dono ajustar sem nova
change. `#313` não especifica N; este change propõe um padrão razoável em vez de bloquear a implementação por essa
decisão, exatamente como `add-stripe-payment-provider` tratou a moeda pendente como parâmetro em vez de bloqueio.

**Por que não reaproveitar `assertUserActive`/`isSubscriptionValid`**: essas funções decidem *acesso*
(`plan-access.service.ts`), comparando `expiresAt` no momento da requisição — não precisam nem devem rodar em lote.
O job de e-mail é uma consulta de leitura própria, separada, porque "quem precisa ser avisado hoje" é uma pergunta
diferente de "este usuário específico tem acesso agora".

### 3. Conteúdo do recibo (`billing.payment-approved`) — só campos que existem

Campos disponíveis hoje, confirmados lendo `payments.service.ts` e os dois providers:

| Campo do e-mail        | Origem                                                              |
|-------------------------|----------------------------------------------------------------------|
| Valor pago               | `Payment.amount` (Mercado Pago: `transaction_amount`; Stripe: `event.amount`, "valor de face", não centavos) |
| Nome do plano             | `Plan.name` (consultado por `planId` da `external_reference`)       |
| Data do pagamento         | `Payment.createdAt` / `Subscription.startedAt`                      |
| Ciclo de cobrança          | `Plan.billingCycle` (`MONTHLY`/`YEARLY`) — usado para a frase "próxima cobrança em" |
| Provedor                   | `Payment.provider` (`"mercadopago"`/`"stripe"`) — exibido como texto genérico ("Pix/cartão via Mercado Pago" ou "cartão via Stripe"), nunca os 4 últimos dígitos do cartão nem bandeira, porque **nenhum dos dois adapters recebe esse dado da API hoje** (`MercadoPagoPayment`/`NormalizedPaymentEvent` não têm campo de método de pagamento detalhado) |

Nenhum campo é inventado além desses. Se o dono quiser exibir método de pagamento detalhado (ex.: "Pix" vs. "cartão de
crédito"), isso exige estender os adapters para capturar `payment_method_id`/`payment_type_id` da API do Mercado
Pago — fora de escopo aqui, registrado como possível extensão futura do recibo, não um requisito deste change.

## Risks / Trade-offs

- [O job diário de expiração roda mesmo sem nenhuma assinatura vencendo, no padrão `{ every: 24h }` que já existe
  para `data-retention`] -> aceito, mesmo custo de execução que o job existente, não um precedente novo.
- [`billing.payment-failed` só cobre Mercado Pago; um usuário pagando com Stripe que tem o cartão recusado não recebe
  aviso] -> aceito e documentado explicitamente em `proposal.md`/`spec.md` como gap de adapter, não escondido;
  registrar como candidato a issue própria quando o produto decidir expor motivo de falha no `StripeProvider`.
- [`billing.subscription-canceled` depende de `fix-payment-webhook-idempotency` (aberta) para ter onde disparar] ->
  os outros cinco e-mails não dependem dela; a implementação pode mesclar os cinco primeiros e deixar o sexto para
  quando `revokePaidPlan` existir, sem bloquear o change inteiro.
- [`dedupeKey` de `billing.subscription-expiring`/`-expired` usando só a data ISO de `expiresAt` assume que duas
  assinaturas do mesmo usuário nunca coexistem — hoje `Subscription.userId` é `@unique` em `schema.prisma`, então
  essa suposição já é garantida pelo schema] -> confirmado lendo `schema.prisma:311` (`userId String @unique`), não
  é um risco na prática.
