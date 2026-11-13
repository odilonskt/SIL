## Context

Estado atual verificado no código: `createCheckout` já cria o `Payment` PENDING com `Payment.id` uuid e
`externalReference = "pending:<id>"`, e o `external_reference` composto `userId:planId:paymentId` (3º segmento = id
local). `StripeProvider` envia `client_reference_id` com essa string, não o id puro; ignora tudo exceto
`checkout.session.completed`; converte `amount_total / 100` (errado para JPY/KRW etc., que têm 0 casas, e para BHD
com 3). `handleStripeWebhook` grava `WebhookEvent` só depois do efeito (falha no meio causa reprocesso sem rastro).
`applyReversedPayment` recebe `MercadoPagoPayment` mas usa dele só `id` e `external_reference`. Não existe trava
`sk_test` em código (só comentário/doc "modo de teste"); as envs Stripe não estão em `env.schema.ts`.

## Decisions

1. **Id**: `client_reference_id` e `metadata.payment_id` = `Payment.id` puro; `metadata.user_id` e `plan_id` para
   conferência. A busca do `Payment` no webhook é por `metadata.payment_id`; o formato composto continua aceito para
   sessões já criadas (compatibilidade). `Idempotency-Key = payment:<Payment.id>` em `sessions.create` (reenvio
   por timeout não cria sessão duplicada). Id exposto em `GET /payments/me/history` (`where: { userId }`).
2. **Prazo**: `expires_at = now + STRIPE_CHECKOUT_TTL_MINUTES` (padrão 30, validado 30..1440). Grava
   `Payment.expiresAt`. Job repetível no `payment-reconciliation` (queue existente, novo job `expire-pending`, a
   cada 5 min) faz `updateMany({ status: PENDING, expiresAt < now }) -> EXPIRED`, sem tocar `MERCADOPAGO`
   (`expiresAt` nulo). Pagamento confirmado depois de `EXPIRED` (corrida) é aceito: `CONFIRMED` vence `EXPIRED`.
3. **Moeda e valor**: `Payment.currency String?` (backfill `brl` por migration nova) e `amountInMinor Int`.
   Interface normaliza `amount` do evento em menor unidade (`amountInMinor`) + `currency`; remove `/100`.
   `Payment.amount Float` continua sendo gravado (`amountInMinor / 10^casas`) para telas antigas.
4. **Eventos**: o provider normaliza para `NormalizedPaymentEvent.status` ampliado:
   `CONFIRMED | FAILED | EXPIRED | REVERSED | IGNORED` (+ `reversalKind: 'refunded' | 'charged_back'`).
   `applyReversedPayment` passa a receber `{ externalReference, planId?, kind }` em vez de `MercadoPagoPayment`
   (refactor sem mudar o comportamento do MP; specs existentes servem de rede). Mapeamento:
   `async_payment_succeeded` = confirmar; `async_payment_failed`/`payment_intent.payment_failed` = `FAILED`
   (não reativa nem revoga); `charge.refunded` (apenas reembolso total; parcial = `IGNORED` + auditoria) e
   `charge.dispute.created` = reverter. Charge/dispute não trazem a Session: localizar o `Payment` por
   `payment_intent` gravado em `Payment.externalReference` na confirmação (ao confirmar, guardar também o
   `payment_intent`; ver decisão em aberto 3).
   `checkout.session.completed` com `payment_status = 'unpaid'` (boleto/débito assíncrono) = `IGNORED`; só
   `async_payment_succeeded` confirma.
5. **Idempotência**: gravar `WebhookEvent` `RECEIVED` antes do efeito (como o MP) e `PROCESSED`/`FAILED` depois,
   na mesma transação do efeito quando possível; chave `(provider, externalEventId)`.
6. **Validação**: no `CONFIRMED`, comparar `amountInMinor` e `currency` do evento com o `Payment` (PENDING). Se
   divergir: não ativa, `Payment` -> `FAILED`, `AuditLog` `PAYMENT_AMOUNT_MISMATCH`, responde 200 (sem reentrega).
   Pagamento sem `Payment` local correspondente: `PAYMENT_UNMATCHED_REFERENCE` (já existente), nunca ativa.
7. **Preços por moeda**: `PlanPrice(planId, currency, amountMinor Int)` com `@@unique([planId, currency])`.
   `Plan.priceInCents` segue como preço BRL. Desconto de indicação aplicado ao preço da moeda. Moedas permitidas:
   `STRIPE_ENABLED_CURRENCIES` (lista, padrão `brl,usd,eur`). Moeda sem `PlanPrice` = 400. Sem conversão cambial.
8. **Escolha do provider**: `provider` continua explícito no DTO nesta change; inferência por moeda/país fica como
   decisão em aberto (hoje: BRL pode ir a MP ou Stripe).
9. **Sem trava de teste**: nenhuma checagem de prefixo; a chave `live` é aceita. Logar apenas (sem o valor)
   se a chave começa com `sk_live_` no boot, para o operador saber o modo. `automatic_payment_methods` não existe
   em Checkout Session; usar `payment_method_types` omitido (métodos dinâmicos do dashboard). Stripe Tax atrás de
   `STRIPE_TAX_ENABLED` (`automatic_tax.enabled`), desligado por padrão.
10. **Env (Zod)**: `STRIPE_SECRET_KEY` (regex `^sk_(test|live)_`), `STRIPE_WEBHOOK_SECRET` (`^whsec_`),
    `STRIPE_CHECKOUT_TTL_MINUTES`, `STRIPE_ENABLED_CURRENCIES`, `STRIPE_TAX_ENABLED`, `STRIPE_WEBHOOK_TOLERANCE_SECONDS`.
    Opcionais, mas em `NODE_ENV=production` com `STRIPE_SECRET_KEY` presente o `STRIPE_WEBHOOK_SECRET` passa a ser
    obrigatório (boot falha), como já é feito com o segredo do Telegram.
11. **Segurança do webhook**: `constructEvent(raw, sig, secret, tolerance)` (padrão 300 s); sem `@Throttle` (mantém a
    decisão atual), mas com limite de corpo (~256 KB) para a rota; nada de payload ou PII em log (só `event.id`,
    `type`); rota `@Public()` apenas por assinatura; comparação de assinatura pelo SDK (timing-safe).
    Evento fora de ordem: `charge.refunded` antes do `completed` não encontra `Payment` CONFIRMED, vira
    `WebhookEvent` `FAILED` retentável para a Stripe reentregar (resposta 500 controlada) em vez de perder.

## Risks / Trade-offs

- Refactor de `applyReversedPayment` toca o fluxo do Mercado Pago: mitigado pelos specs existentes
  (`payments.service.spec`, `payments.webhook-integrity.spec`) rodando inalterados.
- Migration com `amountInMinor` NOT NULL exige backfill `round(amount*100)`; `currency` backfill `brl`.
- `EXPIRED` novo no enum: revisar consumidores de `PaymentStatus` (front, reconciliação, relatórios).
- Moedas de 0 e 3 casas decimais: tabela de expoentes via `Intl`/lista fixa, testada (JPY, BHD).

## Open Questions

1. Valores de `PlanPrice` em USD/EUR (produto) e lista final de moedas habilitadas.
2. Escolher provider por moeda/país no servidor (hoje explícito no DTO) entra agora ou depois?
3. Onde guardar o `payment_intent` para casar `charge.*` com o `Payment`: novo campo `Payment.providerPaymentIntentId`
   (preferido, exige coluna na migration) ou reaproveitar `externalReference`.
4. Disputa: revogar já na abertura (proposto) ou só quando perdida (`charge.dispute.closed`)?
5. Stripe Tax ligado no lançamento? Exige cadastro fiscal no dashboard.
6. `EXPIRED` visível ao usuário no front (Fase 3) e tratamento em relatórios existentes.

## Decisões do usuário (implementação)

1. Moedas habilitadas: `brl,usd,eur`; USD/EUR do seed são proposta derivada do BRL, marcada para revisão.
2. Provider continua explícito no DTO.
3. `payment_intent` em `Payment.providerPaymentIntentId` (coluna nova, índice); também `Payment.planId` para estorno
   e restauração, pois `charge.*` não trazem a sessão.
4. Disputa: revoga na abertura (`charge.dispute.created`) e restaura se ganha (`charge.dispute.closed` com
   `status = won`); perdida só audita.
5. Stripe Tax atrás de `STRIPE_TAX_ENABLED`, desligado por padrão.
6. `expires_at` enviado = TTL + 1 min de folga (a Stripe exige mínimo de 30 min no recebimento), teto 24 h.
