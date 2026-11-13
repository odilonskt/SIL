## 1. Dados (nova migration; nunca editar as existentes)
- [x] 1.1 `schema.prisma`: `PaymentStatus.EXPIRED`; `Payment.currency`, `amountInMinor Int`, `expiresAt DateTime?`; `index([status, expiresAt])`
- [x] 1.2 Modelo `PlanPrice(planId, currency, amountMinor)` com `@@unique([planId, currency])`; migration nova com backfill (`currency='brl'`, `amountInMinor=round(amount*100)`) e `PlanPrice` BRL a partir de `priceInCents`
- [x] 1.3 Seed: `PlanPrice` para `usd`/`eur` (valores a definir com produto); `yarn prisma:generate`

## 2. Config e env
- [x] 2.1 `env.schema.ts` + `env.schema.spec.ts`: variáveis Stripe (design 10), regra de produção
- [x] 2.2 `.env.example` (raiz e backend), `docs/ENVIRONMENT_VARIABLES.md`, `docs/DEPLOY.md`: remover "modo de teste"

## 3. Provider e interface
- [x] 3.1 `payment-provider.interface.ts`: evento normalizado com `amountInMinor`, `currency`, `paymentId`, status ampliado, `reversalKind`
- [x] 3.2 `StripeProvider.createCheckout`: `client_reference_id`/`metadata`, `expires_at`, `Idempotency-Key`, `automatic_tax` por flag, sem trava `sk_*`
- [x] 3.3 `StripeProvider.parseWebhookEvent`: 7 eventos, tolerância, expoente de moeda, sem log de payload
- [x] 3.4 Adequar `MercadoPagoProvider` ao contrato (BRL, `currency: 'brl'`) e `payment-provider.contract.spec.ts`

## 4. Service e fluxo
- [x] 4.1 `createCheckout`: moeda habilitada + `PlanPrice`, grava `currency`/`amountInMinor`/`expiresAt`, desconto de indicação por moeda
- [x] 4.2 Refatorar `applyReversedPayment` para entrada neutra (sem `MercadoPagoPayment`), MP inalterado
- [x] 4.3 `handleStripeWebhook`: `RECEIVED` antes do efeito, validação valor+moeda, mapeamento de eventos, fora de ordem, `AuditLog`
- [x] 4.4 Job `expire-pending` no `payment-reconciliation` (repetível) + `checkout.session.expired`
- [x] 4.5 `GET /payments/me/history` expõe `id`, `currency`, `amountInMinor`, `expiresAt`; Swagger
- [x] 4.6 Limite de corpo na rota do webhook; `DTO`: moeda em lista habilitada

## 5. Testes e docs
- [x] 5.1 Jest: provider (cada evento, JPY/BHD), service (divergência, expiração, tardio, fora de ordem, reentrega), contrato
- [x] 5.2 `payments.webhook-integrity.spec.ts` estendido (assinatura, timestamp, corpo grande)
- [x] 5.3 `docs/PAYMENTS.md` (fluxo, eventos, ids, expiração); sincronizar `stripe-checkout` ao arquivar
- [x] 5.4 `yarn type-check`, `lint:check`, suíte backend completa (nice, 1 worker)
