## Why

O Stripe hoje só serve para teste: cobra em moeda passada pelo cliente, escuta apenas `checkout.session.completed`,
não guarda a moeda do `Payment`, não expira checkouts abandonados e confia no payload do webhook (valor lido de
`amount_total`, sem comparar com o que foi cobrado). Para lançar para clientes reais em várias moedas precisamos de
um fluxo global, rastreável por um id por pagamento e seguro contra evento forjado, repetido ou fora de ordem.

## What Changes

- **Id por pagamento**: `Payment.id` (uuid, já existente) vai em `metadata.payment_id` e `client_reference_id` da
  Checkout Session e é a `Idempotency-Key` da criação da sessão; é exposto no histórico e nos recibos/e-mails.
- **Prazo do checkout**: Session criada com `expires_at` (padrão 30 min, configurável, limites da Stripe 30 min a
  24 h); `Payment.expiresAt`; job BullMQ marca `PENDING` vencido como `EXPIRED` (novo valor de `PaymentStatus`);
  evento `checkout.session.expired` também marca `EXPIRED`.
- **Moeda por pagamento**: `Payment.currency` (ISO 4217, minúsculo) e `Payment.amountInMinor Int` (valor exato na menor
  unidade); `Payment.amount Float` é mantido por compatibilidade, deixa de ser fonte de verdade.
- **Eventos extras** (reaproveitando `applyReversedPayment`, hoje acoplado ao tipo do Mercado Pago): 
  `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `charge.refunded`,
  `charge.dispute.created`, `payment_intent.payment_failed`.
- **Validação**: valor e moeda do evento são comparados ao `Payment` gravado; divergência não ativa plano.
- **Preços por moeda**: tabela `PlanPrice(planId, currency, amountMinor)`; moedas habilitadas por env.
- **Remoção da trava de teste**: nenhuma lógica nem documentação restringe a `sk_test_*`; chave live aceita.
- **Env no Zod**: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` etc. entram em `env.schema.ts`.
- **Segurança do webhook**: tolerância de timestamp explícita, limite de corpo, sem log de payload.

Sem BREAKING para o Mercado Pago (continua só BRL). `createCheckout` com `provider: "stripe"` passa a exigir
moeda habilitada **e** com preço cadastrado (antes: qualquer moeda ISO 4217 sobre `priceInCents`).

## Capabilities

### New Capabilities
- `stripe-global-payments`: id por pagamento, prazo, moeda, eventos, validação e segurança do Stripe em produção.

### Modified Capabilities
- `stripe-checkout` (change `add-stripe-payment-provider`, ainda não arquivada): requisitos "roda em modo de teste" e
  "moeda explícita sobre `priceInCents`" ficam superados por esta change; sincronizar ao arquivar.

## Impact

- `packages/backend/prisma/schema.prisma` + **nova** migration (nunca editar as existentes).
- `payments/providers/stripe.provider.ts`, `payments.service.ts`, `payments.controller.ts`,
  `dto/create-checkout.dto.ts`, `interfaces/payment-provider.interface.ts`, `payment-reconciliation.*`.
- `config/env.schema.ts`, `.env.example` (raiz e backend), `docs/ENVIRONMENT_VARIABLES.md`, `docs/PAYMENTS.md`.
- Seed de planos (`PlanPrice`). Frontend (seletor de moeda, status com id e prazo) é a Fase 3, fora desta change.
