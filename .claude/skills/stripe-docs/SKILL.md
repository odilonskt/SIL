---
name: stripe-docs
description: Reúne fatos da documentação oficial da Stripe (lida em 2026-11-30) sobre Checkout Sessions, produtos e Prices, webhooks e assinatura, idempotência, reembolsos, erros, versão de API e do SDK Node, modo de teste, BRL, Pix e boleto. Usar ao mexer em `modules/payments` (checkout, webhook, catálogo, moeda), subir o `stripe` do backend, tratar erro da Stripe ou planejar reembolso, Pix ou boleto. Regras de segurança, LGPD e chaves ficam no agent `stripe`.
---

# stripe-docs (só da doc oficial, lida em 2026-11-30)

Base das URLs: `S` = https://docs.stripe.com . A doc veio em pt-BR e em inglês, via WebFetch (resumo de modelo, não HTML bruto).
Leia só a referência da tarefa. Cada arquivo traz URL da fonte e uma linha "Não verificado".
A regra de webhook, de chave e de LGPD do SIL está em `.claude/agents/stripe.md`: não repita aqui, siga lá.

| Tarefa | Referência |
|---|---|
| Criar Checkout Session, Price/Product, `expires_at`, `client_reference_id`, metadata, Adaptive Pricing | references/checkout-e-produtos.md |
| Webhook: assinatura, corpo bruto, tolerância, retentativa, duplicados, eventos do Checkout, entrega de pedido | references/webhooks-e-eventos.md |
| Reembolso, erros por tipo, idempotência, retentativa de rede, cartões de teste | references/reembolso-erros-idempotencia.md |
| BRL, menor unidade, mínimos, Pix, boleto, parcelamento; versão de API e do SDK | references/brasil-moeda-metodos.md |

## 10 armadilhas

1. O SDK usa a versão de API fixa da sua release (18.5.0: `2025-08-27.basil`; 23.2.0: `2026-11-18.endive`); o evento de webhook usa a versão do endpoint ou da conta. Alinhe as duas. `S/api/versioning`, `S/sdks/set-version`
2. A assinatura exige o corpo bruto; qualquer parse ou reserialização antes quebra a verificação. `S/webhooks`
3. Tolerância padrão de 5 minutos; nunca `0` (desliga a checagem de recência; no SDK 23.0.0 passar `0` pula a checagem). `S/webhooks`, https://raw.githubusercontent.com/stripe/stripe-node/master/CHANGELOG.md
4. Responda `2xx` antes da lógica pesada; produção reenvia por até 3 dias, sandbox 3 vezes em poucas horas; sem garantia de ordem, deduplique por `event.id`, não por `created`. `S/webhooks`
5. Entrega só pelo webhook, nunca só pela página de sucesso; `checkout.session.completed` pode vir `unpaid` em método assíncrono: confira `payment_status` e espere `async_payment_succeeded`. `S/checkout/fulfillment`
6. `Idempotency-Key` vale só para `POST`, até 255 caracteres, guardada por pelo menos 24 h; parâmetros diferentes com a mesma chave dão erro; o `500` também fica em cache. `S/api/idempotent_requests`
7. Erro de conexão ou `5xx` é resultado indeterminado: repita com a mesma chave e os mesmos parâmetros nas primeiras 24 h, depois reconcilie; chave nova pode duplicar a operação. `S/error-low-level`
8. `amount` é inteiro na menor unidade (`1000` = USD 10; JPY 10 = `10`); ISK e UGX têm 2 casas na API; mínimo de BRL é 0,50. `S/currencies`
9. Reembolso: só para a forma de pagamento original, a tarifa original não volta, Pix tem janela de 90 dias e não cancela, boleto exige os dados bancários do cliente (`requires_action`). `S/refunds`, `S/payments/pix`, `S/payments/boleto`
10. `expires_at` da Session fica entre 30 min e 24 h (padrão 24 h); o vencimento do Pix é outro prazo (padrão 4 h após confirmar, 60 s a 14 dias) e o do boleto é em dias (padrão 3, de 0 a 60). `S/api/checkout/sessions/create`, `S/payments/pix/accept-a-payment`, `S/payments/boleto`

## No SIL (conferido em `packages/backend/src/modules/payments`, 2026-11-30)
- `package.json` pede `stripe ^18.5.0`; o instalado é 18.5.0 e fixa `2025-08-27.basil` (`cjs/apiVersion.js`). O `new Stripe(key, { timeout })` do `stripe.provider.ts` não passa `apiVersion`, então vale o do SDK. O último `stripe` no npm é 23.2.0 (2026-11-19), 5 majors acima.
- Checkout só em `mode: 'payment'`, com `adaptive_pricing: { enabled: false }`, `client_reference_id` e `metadata` com o `Payment.id`, `expires_at` e `idempotencyKey: payment:<id>`. Não há `payment_method_types`: os métodos (Pix, boleto) vêm das configurações do Dashboard.
- Catálogo: `lookup_key` `sil_<tier>_<monthly|yearly>` (`utils/stripe-catalog.ts`); o valor cobrado é sempre o do servidor, com `price_data` ligado ao mesmo Product quando difere do Price.
- Webhook: `POST /payments/webhooks/stripe`, `@Public()` + `@SkipThrottle` nos dois throttlers, `rawBody: true` no `main.ts`, teto de 256 KiB, `constructEvent` com tolerância de `STRIPE_WEBHOOK_TOLERANCE_SECONDS` (30 a 3600, padrão 300: nunca 0). Falha de assinatura vira 401.
- Eventos tratados: `checkout.session.completed|async_payment_succeeded|async_payment_failed|expired`, `payment_intent.payment_failed`, `charge.refunded`, `charge.dispute.created|closed`; o resto responde 200 sem gravar. Dedup em `WebhookEvent` único por `(provider, externalEventId)`; erro nos efeitos sobe e a Stripe reentrega.
- Não há `refunds.create` no código: o reembolso é feito fora (Dashboard) e o SIL só reage a `charge.refunded` (total vira `REVERSED`, parcial vira `IGNORED` com auditoria). `refund.created|updated|failed` não são tratados.
- Moeda: `utils/currency.ts` tem 15 zero-decimal e 7 com 3 casas, fixos no código (as listas não foram conferidas contra a doc nesta leitura); `STRIPE_ENABLED_CURRENCIES` padrão `brl,usd,eur`. O SDK não tem `maxNetworkRetries` explícito (o padrão do 18.5.0 no código-fonte é 2).

## Não verificado
- Dashboard real: versão de API da conta e do endpoint de webhook, métodos habilitados (Pix, boleto) e se o Adaptive Pricing está ligado.
- Pix e boleto de ponta a ponta no Checkout do SIL (sem `payment_method_types`); parcelamento de cartão no Brasil (a página de installments não lista o Brasil).
- Divergência: a página do boleto marca reembolso como não suportado, a de reembolsos descreve boleto em `requires_action`.
- Changelog 18.5.0 -> 23.2.0 só lido até o 22.3.0; não há guia de migração dos majors 19 a 22.
