## Why

Esta change resolve as issues #33 e #284 (o #284 é o mesmo defeito achado por outro ângulo, na auditoria do change
`affiliate-coupons`) e é implementada junto com `add-payment-webhook-reconciliation` (#105) no mesmo PR, porque as duas
mexem no mesmo método.

O webhook do Mercado Pago grava a notificação como "já processada" **antes de saber se o pagamento terminou**, e
nunca desfaz o plano quando o dinheiro volta. Verificado em `packages/backend/src/modules/payments/payments.service.ts`
(`handleMercadoPagoWebhook`, linhas 53-98):

- `:73-83` descarta como duplicata qualquer `data.id` já gravado em `WebhookEvent` (chave única
  `provider + externalEventId`, `schema.prisma:327-334`).
- `:87-95` consulta o pagamento real, ativa o plano só se `status === 'approved'` e **grava o `WebhookEvent` para
  qualquer status**. Pix e boleto nascem `pending` com o **mesmo** `data.id` com que depois ficam `approved`: a primeira
  notificação (`pending`) grava o evento, e a segunda (`approved`) é descartada como duplicada. O cliente pagou e o
  plano não ativa. Quem sente: o cliente que paga por Pix/boleto, e o suporte.
- Só `approved` é tratado. `refunded` e `charged_back` não fazem nada: o plano pago continua ativo depois de reembolso
  ou chargeback (o enum `PaymentStatus` já tem `REFUNDED`, mas nada o grava).
- `:218-267` (`activateSubscriptionFromPayment`) não compara `transaction_amount` com `plan.priceInCents` nem a moeda
  com `BRL`: um pagamento de valor menor com a `external_reference` de um plano caro ativaria o plano caro.
- A checagem de duplicata (`findUnique`, `:73`) e a gravação (`create`, `:93`) são passos separados: duas entregas
  simultâneas passam pela checagem e executam duas vezes.
- `payments/utils/verify-mercadopago-signature.ts:29-45` valida o HMAC sobre `id`, `request-id` e `ts`, mas **não olha
  o valor de `ts`**: uma notificação assinada capturada vale para sempre.

**Correções de fato frente ao briefing**: os números de linha do briefing (`:142-164`, `:158-161`, `:316-326` em
`payments.service.ts`; `:381-398` no verificador) não existem; `payments.service.ts` tem 283 linhas e o verificador 46.
Os trechos reais são os citados acima. O `PlanAccessService` hoje **não tem** método de revogação
(`shared/plan-access/plan-access.service.ts` só tem `assignFreePlan`, `assertUserActive`, `hasApiAccess`,
`assertCanGenerateAffiliateLink` e `assertCanPublish`): a revogação exige criar esse método. A
verdade sobre o status continua vindo da API do Mercado Pago (`fetchRealPayment`), o que já está certo e deve ser
preservado.

## What Changes

- **Idempotência por pagamento + status terminal.** O `WebhookEvent` passa a ser gravado só depois de processar um
  status terminal (`approved`, `refunded`, `charged_back`), com `externalEventId = "<payment id>:<status>"`, **na mesma
  transação** dos efeitos. `pending`, `in_process`, `authorized` e demais não terminais respondem `200` sem gravar
  evento e sem efeito, de modo que o `approved` seguinte processa normalmente. Uma colisão da chave única (entrega
  simultânea) vira `duplicate: true`, sem segundo efeito.
- **Valor e moeda validados** contra o plano da `external_reference`: se não baterem, nada é ativado, grava-se auditoria
  `PAYMENT_AMOUNT_MISMATCH` e o webhook responde `200` (o Mercado Pago não deve reentregar para sempre).
- **`refunded` e `charged_back` revogam o plano** por um novo método de `PlanAccessService`
  (`revokePaidPlan`), registram o `Payment` como `REFUNDED` e gravam auditoria (`PAYMENT_REFUNDED` ou
  `PAYMENT_CHARGED_BACK`), sem migration.
- **Janela de `ts` de 24 h (não 10 min)**: o verificador rejeita `ts` não numérico ou a mais de 24 horas do relógio do
  servidor, nos dois sentidos, e normaliza segundos/milissegundos pela magnitude. A pesquisa na documentação oficial
  (2026-11-06) mostrou reentrega a cada 15 min sem dizer se o `ts` é renovado: uma janela de 10 min poderia derrubar
  reentrega legítima e perder pagamento. Decisão e evidências em `design.md`.
- **Valor aceito com desconto de indicação**: o valor pago é comparado com o preço do plano **ou**, para usuário
  indicado, com o preço com desconto de indicação (`ReferralsService.acceptedPaidCents`), porque o checkout cobra esse
  valor. Sem isso, a validação reprovaria pagamentos legítimos de primeira compra com indicação.
- **Pedido do dono do produto (junto deste PR): IP e id de transação.** O `Payment` passa a nascer no checkout
  (`PENDING`, com `ipAddress` de `req.ip`, que já respeita `TRUST_PROXY_HOPS`); `Payment.id` é o número da transação
  estável; o `external_reference` enviado ao provedor ganha um 3º segmento (`<userId>:<planId>:<Payment.id>`) e o webhook
  promove a linha `PENDING` em vez de criar outra. Ver `specs/payment-checkout-record/spec.md`.
- Fora de escopo: reconciliação periódica por `GET /v1/payments/search` (pagamentos cuja notificação nunca chegou);
  pagamento recorrente/assinatura do Mercado Pago (`preapproval`); disputa parcial (reembolso parcial hoje chega como
  `refunded` só quando total, e o parcial não é tratado); trocar `Payment.amount` de `Float` para centavos inteiros
  (migration); rate limit do webhook (continua isento de propósito, ver comentário no controller).

## Capabilities

### New Capabilities
- `mercadopago-webhook-processing`: o webhook do Mercado Pago ativa e revoga o plano de forma idempotente por
  pagamento e status, valida valor e moeda, e rejeita assinatura velha.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de pagamentos -->

## Impact

- `packages/backend/src/modules/payments/payments.service.ts` e `payments.service.spec.ts` (hoje o spec testa
  "é idempotente" no sentido antigo e precisa ser ajustado), `utils/verify-mercadopago-signature.ts` e seu `.spec.ts`
  (fixtures usam `ts=1700000000`, de 2023: passam a usar o instante atual).
- `packages/backend/src/modules/shared/plan-access/plan-access.service.ts` (novo `revokePaidPlan`) e
  `plan-access.service.spec.ts` (criar, se não existir).
- `payments.module.ts`: importar `PlanAccessModule` (que exporta `PlanAccessService`).
- Migration `payment_checkout_ip_address` (coluna `Payment.ipAddress` opcional). Sem dependência nova. O formato de `WebhookEvent.externalEventId`
  muda para `"<id>:<status>"`: linhas antigas (só `<id>`) continuam na tabela e deixam de casar. Para uma reentrega
  de um `approved` antigo não estender a assinatura (hoje cada ativação recalcula `startedAt`/`expiresAt`), a ativação
  passa a ser **no-op quando o `Payment` daquele id já está `CONFIRMED`**.
