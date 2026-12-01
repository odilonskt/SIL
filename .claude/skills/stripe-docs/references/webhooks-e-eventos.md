# Webhooks, assinatura e eventos

Fontes (lidas em 2026-11-30, via WebFetch):
- https://docs.stripe.com/webhooks (em pt-BR; página longa, lida por trechos)
- https://docs.stripe.com/checkout/fulfillment.md?ui=full-page
- https://docs.stripe.com/error-handling.md?lang=node
- https://raw.githubusercontent.com/stripe/stripe-node/master/CHANGELOG.md (repositório oficial do SDK; lida só até o 22.3.0)

## Assinatura
- Cabeçalho `Stripe-Signature` com `t=` (timestamp) e um ou mais `v1` (HMAC SHA-256 de `timestamp.payload` com o segredo `whsec_`). Basta um `v1` válido; vários aparecem ao revogar um segredo (o antigo pode ficar até 7 dias).
- Exige o corpo bruto; "qualquer manipulação no corpo bruto causa falha". Em Express, registre a rota antes do parser de JSON.
- Tolerância padrão das bibliotecas: 5 minutos. "Não use `0`": desliga a recência. Mantenha o relógio com NTP.
- Cada endpoint tem o seu segredo; teste e produção têm segredos diferentes. Girar o segredo: revogar no Workbench, com expiração imediata ou em até 7 dias.
- Node: `stripe.webhooks.constructEvent(rawBody, signature, secret, tolerance?)`. Falha vira `StripeSignatureVerificationError`; responda `400`. No SDK 22.6.2 o segredo não pode ser vazio; no 23.0.0 `tolerance` omitida usa o padrão e `0` pula a checagem; no 23.2.0 a mensagem de erro diz se o problema é o segredo ou o corpo alterado.
- A Stripe envia de uma lista de IPs publicados (`/ips`); a doc sugere liberar só eles no firewall.

## Entrega
- Retorne `2xx` rápido, antes de lógica que possa dar timeout.
- Produção: novas tentativas por até 3 dias com recuo exponencial. Sandbox: 3 tentativas em poucas horas. Reenvio manual: Dashboard até 15 dias, CLI (`stripe events resend`) até 30 dias; reenviar à mão não cancela as tentativas automáticas.
- Sem garantia de ordem. `created` tem resolução de segundos: não use para ordenar nem para saber se já processou. Use `event.id`.
- Duplicados: registre os ids processados. Às vezes saem dois eventos para o mesmo fato: identifique por `data.object.id` mais `type`.
- O formato do `Event` é o da versão de API do endpoint (ou da conta) quando o evento ocorreu; não muda depois.

## Checkout: eventos que importam
- `checkout.session.completed`: o cliente terminou. Em método assíncrono (boleto, débito) `payment_status` ainda pode ser `unpaid`.
- `checkout.session.async_payment_succeeded` / `async_payment_failed`: resultado do método assíncrono. A doc manda tratar os dois.
- A doc de entrega: a função de entrega pode rodar várias vezes e até em paralelo para a mesma Session (webhook e página de sucesso); torne-a idempotente, recupere a Session com `expand: ['line_items']` e confira `payment_status` antes de entregar.
- Webhook é obrigatório; a página de sucesso sozinha não basta (o cliente pode não chegar nela).
- Teste local: `stripe listen --forward-to localhost:PORTA/rota`, que mostra um `whsec_` próprio da CLI (a doc pede CLI v1.51.0 ou mais nova para `--all-snapshot`).

## Pix e boleto nos eventos
- Pix: confirmação imediata; vencido, chega `payment_intent.payment_failed`. Boleto: confirma em até 1 dia útil, assíncrono.
- Disputa de Pix: `charge.dispute.created`; não é possível contestar nem enviar evidência.

Não verificado: lista completa de tipos de evento (página `api/events/types` não lida); formato de evento thin; comportamento de `checkout.session.expired` (só aparece no nome); detalhes do corpo de `charge.refunded` além do que a página de reembolsos diz.
