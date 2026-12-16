# Pagamentos (Stripe)

Código em `packages/backend/src/modules/payments/`. Spec: `openspec/changes/stripe-pagamento-global/`.

## Provedor

O único provedor é a Stripe. O Mercado Pago foi removido (#100): sem rota de webhook, sem `MERCADOPAGO_*` e sem a
reconciliação diária dele. Pagamentos e webhooks antigos ficam no banco com `provider = "mercadopago"` (só leitura), e
assinaturas já pagas por ele valem até `expiresAt`; a renovação passa pela Stripe.

| | Stripe |
| --- | --- |
| Moeda | `brl` (padrão quando o cliente não informa), `usd`, `eur` por padrão (`STRIPE_ENABLED_CURRENCIES`) |
| Preço | `PlanPrice(planId, currency, amountMinor)`, sem conversão cambial |
| Prazo do checkout | `STRIPE_CHECKOUT_TTL_MINUTES` (30 a 1440) |
| Webhook | `POST /payments/webhooks/stripe` (`Stripe-Signature`) |

O DTO do checkout só aceita `provider: "stripe"` (ou omitido); qualquer outro valor, inclusive `mercadopago`, responde
400. `currency` é opcional (padrão `brl`). Chaves `sk_test_*` e `sk_live_*` têm o mesmo comportamento; o boot só loga o
modo (`test` ou `live`), nunca a chave. Variáveis: `docs/ENVIRONMENT_VARIABLES.md`.

## Id do pagamento

`Payment.id` (uuid) nasce em `createCheckout` e é o número da transação do checkout ao recibo:

- Stripe: `client_reference_id`, `metadata.payment_id` (também em `payment_intent_data.metadata`) e a
  `Idempotency-Key` `payment:<Payment.id>` da criação da sessão (reenvio por timeout devolve a mesma sessão).
- `external_reference` do checkout: `<userId>:<planId>:<paymentId>` (3º segmento = `Payment.id`).
- Exposto em `GET /payments/me/history` (só os pagamentos do usuário autenticado) e na resposta do checkout
  (`transactionId`, mais `expiresAt`, o fim do prazo da sessão).

`Payment.externalReference` nasce `pending:<id>` e vira o id do provedor (Session da Stripe) na confirmação; não é o
número exibido ao usuário. `providerPaymentIntentId` é gravado na confirmação: `charge.*` e disputas não trazem a
Session e são casados por ele. `Payment.planId` guarda o plano vendido.

## Valor e moeda

`Payment.amountInMinor` (inteiro na menor unidade) e `Payment.currency` (ISO 4217 minúsculo) são a fonte de verdade;
`Payment.amount` (Float) fica por compatibilidade. Moedas sem casas (JPY, KRW...) e com 3 casas (BHD, KWD...) seguem
`utils/currency.ts`: nunca se divide por 100 às cegas. O desconto de indicação incide sobre o preço da moeda. Stripe
Tax (`automatic_tax`) só liga com `STRIPE_TAX_ENABLED=true` e exige cadastro fiscal no painel (não está disponível
para contas de todos os países: na conta de teste do projeto a Stripe responde "Stripe Tax isn't yet supported for
your country").

## Catálogo de planos na Stripe

Cada plano pago existe na Stripe como um Product por tier (`sil_starter`, `sil_pro`, `sil_business`,
`sil_enterprise`; FREE não é cobrado) e um Price **avulso** (`one_time`) por tier e ciclo, com `lookup_key`
`sil_<tier>_<monthly|yearly>` e as moedas em `currency_options`. Os ids de Product e os `lookup_key` são únicos na
conta: recriar falha em vez de duplicar. Só `app`, `plan_tier` e `billing_cycle` vão no `metadata` (nada de dado
pessoal). A chave é derivada em `utils/stripe-catalog.ts`; nada novo no banco.

**O valor cobrado continua vindo do banco** (`PlanPrice`, já com o desconto de indicação). O catálogo só evita criar
um Product novo a cada checkout (`StripeProvider.resolveLineItem`):

| Situação | Item do checkout |
| --- | --- |
| Price do catálogo com o mesmo valor na moeda | O Price do catálogo (e `currency` fixada na sessão) |
| Valor diferente (desconto de indicação, ou catálogo defasado) | `price_data` com o valor do servidor ligado ao Product do catálogo |
| Sem catálogo na conta, Price recorrente ou falha na consulta | Comportamento antigo: Product avulso com o nome do plano |

O webhook compara valor e moeda ao `Payment` gravado (ver "Segurança do webhook"), então um Price do catálogo
errado nunca ativa plano por valor menor. O catálogo da conta de teste foi criado pelo MCP da Stripe; para
produção, criar os mesmos Products e Prices (mesmos ids e `lookup_key`) na conta live antes de depender deles.
Os valores USD/EUR foram aprovados pelo dono em 2026-11-16 (tabela em `prisma/seed.ts`, `FOREIGN_PRICES_MINOR`):
BRL convertido pelo câmbio de referência do BCE do dia (1 EUR = 1,1014 USD = 6,2838 BRL), arredondado para cima até
"x,99". A entrada no mercado é por fases (Brasil, depois EUA, depois Europa): o que o cliente vê em cada fase é
`STRIPE_ENABLED_CURRENCIES` (só `brl` na fase 1, `brl,usd` na 2, `brl,usd,eur` na 3), e o catálogo da Stripe ganha
`currency_options` de cada moeda na fase dela. **O seed não sobrescreve** USD/EUR que já existem no banco: um banco
que rodou o seed antigo (câmbio 5,5/6,0) precisa de um `UPDATE` em `PlanPrice` antes de liberar a moeda.

Toda sessão vai com `adaptive_pricing: { enabled: false }`: a Stripe vem com o adaptive pricing ligado e, ligado,
converteria o valor para a moeda local do cliente, o que contradiz "sem conversão cambial" (BR-PAY-010).

## Prazo e expiração

A sessão é criada com `expires_at = agora + TTL + 1 min` (a folga evita que um TTL de 30 min chegue à Stripe com
menos de 30; o total nunca passa de 24 h) e `Payment.expiresAt` guarda o mesmo instante. Expiram por dois caminhos:

- Job `expire-pending` na fila `payment-reconciliation` (a cada 5 min, só com `STRIPE_SECRET_KEY`): `PENDING` com
  `expiresAt` vencido vira `EXPIRED`. Não toca confirmados nem pagamentos no prazo.
- Evento `checkout.session.expired`.

Confirmação válida depois de `EXPIRED` (ou `FAILED`, nova tentativa de cartão) vira `CONFIRMED` e ativa o plano.

## Eventos da Stripe

| Evento | Efeito |
| --- | --- |
| `checkout.session.completed` (`paid`) | Confirma: valida valor e moeda, ativa a assinatura |
| `checkout.session.completed` (`unpaid`) | Ignorado; boleto/débito só confirmam em `async_payment_succeeded` |
| `checkout.session.async_payment_succeeded` | Confirma |
| `checkout.session.async_payment_failed`, `payment_intent.payment_failed` | `PENDING` -> `FAILED`; não ativa nem revoga |
| `checkout.session.expired` | `PENDING` -> `EXPIRED` |
| `charge.refunded` total | `REFUNDED` + revoga (`PAYMENT_REFUNDED`); parcial só audita (`PAYMENT_PARTIAL_REFUND`) |
| `charge.dispute.created` | Revoga na abertura (`PAYMENT_CHARGED_BACK`) |
| `charge.dispute.closed` ganha | Volta a `CONFIRMED`, reativa o plano se o período pago segue vigente e não há pagamento mais recente (`PAYMENT_DISPUTE_WON`); perdida só audita (`PAYMENT_DISPUTE_LOST`) |
| outros | `200` sem efeito |

Revogação segue a regra única de `applyReversedPayment` (entrada neutra, igual para os dois provedores): não revoga
se há pagamento confirmado mais recente ou se a assinatura já está em outro plano.

## Segurança do webhook

1. Corpo acima de 256 KB: `413` antes de qualquer verificação.
2. Assinatura e tolerância de timestamp (`STRIPE_WEBHOOK_TOLERANCE_SECONDS`, padrão 300): falha = `401` genérico,
   sem ler banco nem gravar `WebhookEvent`.
3. `WebhookEvent` `RECEIVED` antes do efeito (chave `(provider, event.id)`), claim atômico e efeitos na mesma
   transação. Reentrega de evento já processado: `200` com `duplicate: true`.
4. Valor e moeda do evento são comparados ao `Payment` gravado; divergência não ativa, marca `FAILED`, grava
   `PAYMENT_AMOUNT_MISMATCH` e responde `200`. Sem `Payment` correspondente: `PAYMENT_UNMATCHED_REFERENCE`.
5. Evento fora de ordem (estorno antes da confirmação): erro `503` controlado, `WebhookEvent` `FAILED`, a Stripe
   reentrega.
6. Logs e `WebhookEvent.lastError` só têm `event.id`, tipo e mensagem truncada; nunca payload nem dados pessoais.

## Pendências de produto

- Preços USD/EUR do seed são os aprovados em 2026-11-16 (ver "Catálogo de planos na Stripe"). O seed não
  sobrescreve USD/EUR já existentes: bancos que rodaram o seed antigo precisam de `UPDATE` em `PlanPrice`.
- Comissão de indicação só é registrada para pagamentos em BRL (o desconto e o preço do plano da indicação são em centavos de real).
- Frontend (seletor de moeda, status com id e prazo): Fase 3, fora desta change.

## Roteiro de teste manual (somente modo de teste)

Use chaves `sk_test_`/`whsec_` locais; o backend recusa `sk_live_` fora de produção. Nunca use cartão real.

1. Backend em `:3001` e frontend em `:3000`. Encaminhe os webhooks: `stripe listen --forward-to localhost:3001/payments/webhooks/stripe`.
   O CLI imprime o `whsec_...` da sessão: coloque-o em `STRIPE_WEBHOOK_SECRET` do seu `.env` local e reinicie.
2. **Pagamento aprovado:** em `/settings/billing` assine um plano e pague com `4242 4242 4242 4242` (data futura, CVC qualquer).
   Esperado: volta em `?status=success`, aparece "Estamos confirmando seu pagamento" e depois "Pagamento confirmado"; o `Payment` fica `CONFIRMED` e a assinatura `ACTIVE`.
3. **Assinatura inválida:** `curl -i -X POST localhost:3001/payments/webhooks/stripe -H 'Stripe-Signature: t=1,v1=bad' -H 'Content-Type: application/json' -d '{}'`.
   Esperado: 401, nenhuma linha nova em `WebhookEvent`.
4. **Evento duplicado:** `stripe events resend <evt_id>` (ou reenvie pelo Dashboard de teste). Esperado: 200, `duplicate: true`, plano ativado uma só vez.
5. **Cartão recusado:** pague com `4000 0000 0000 0002`. Esperado: a Stripe recusa na própria página; o `Payment` fica `PENDING` até `expiresAt` e então `EXPIRED` (job `expire-pending`).
6. **Webhook perdido (reconciliação):** pare o `stripe listen`, pague com `4242...`, aguarde passar `expiresAt` (ou ajuste-o no banco local) e deixe o job `expire-pending` rodar.
   Esperado: o `Payment` vira `CONFIRMED` (não `EXPIRED`) e o plano é ativado, pela consulta da sessão na Stripe. Com a Stripe fora do ar, o `Payment` segue `PENDING` e é tentado de novo na rodada seguinte.
