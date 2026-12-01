# Checkout Sessions, produtos e Prices

Fontes (lidas em 2026-11-30, via WebFetch):
- https://docs.stripe.com/api/checkout/sessions/create.md (API versão 2026-11-18.endive)
- https://docs.stripe.com/checkout/fulfillment.md?ui=full-page
- https://docs.stripe.com/payments/currencies/localize-prices/adaptive-pricing.md?payment-ui=stripe-hosted
- tipos do SDK instalado: `packages/backend/node_modules/stripe/types/Checkout/SessionsResource.d.ts` (18.5.0)

## Criar a Session
- `mode` é obrigatório: `payment` (único), `setup` ou `subscription`. `line_items` é obrigatório em `payment` e `subscription`; em `payment` o máximo é 100 itens.
- `expires_at`: epoch em segundos, de 30 minutos a 24 horas depois da criação; padrão 24 h.
- `client_reference_id`: até 200 caracteres, para casar a Session com o seu sistema.
- `metadata`: pares chave/valor na Session. Para chegar no PaymentIntent, a doc de `payment_intent_data` é a referência (o SIL envia nos dois).
- `currency`: minúsculas, ISO 4217, moeda aceita pela Stripe. Obrigatório só em `setup` sem `allowed_payment_method_types`.
- `ui_mode` padrão `hosted_page`. `success_url` e `cancel_url` não valem em `embedded_page` nem `elements` (use `return_url`). `{CHECKOUT_SESSION_ID}` na URL é trocado pelo id.
- Métodos: `payment_method_types` é lista fixa; sem ela vale a lista dinâmica do Dashboard. `allowed_payment_method_types` filtra a lista dinâmica, `excluded_payment_method_types` exclui (só com métodos geridos pelo Dashboard). `pix` e `boleto` estão nos enums.
- A doc manda validar a requisição no servidor e proteger o endpoint de criação de Session com controle de acesso e limite de repetição.

## Price e Product
- `line_items[].price` usa um Price existente; `price_data` cria na hora (`currency`, `unit_amount`, `product` ou `product_data`). Price recorrente não entra em `mode: payment`.
- Pix só aceita Session com todos os itens em `brl` e linha usada uma vez (pagamento único). Fonte: `/payments/pix/accept-a-payment`.
- `lookup_key` em Price e `prices.list({ lookup_keys })` são recursos da API de Prices; esta pesquisa não leu a página de Prices (ver Não verificado).

## Adaptive Pricing
- Converte o preço para a moeda local do cliente, com taxa de câmbio garantida por 24 h; o cliente paga 2 a 4% de conversão, o lojista 0%.
- Sempre ligado em Payment Links; em Checkout é gerido nas configurações do Dashboard. O parâmetro `adaptive_pricing` existe na criação da Session.
- Não vale se o Price já tem `currency_options` para a moeda local, nem com `capture_method: manual`.
- Session e PaymentIntent refletem a moeda e o valor de integração; quando o cliente paga em outra moeda, `checkout.session.completed` traz `presentment_details` (`presentment_amount`, `presentment_currency`).
- Reembolso sai na moeda de integração e a Stripe devolve na moeda paga, com a mesma taxa.

## Entrega depois do pagamento
- Veja references/webhooks-e-eventos.md. Com `success_url` e webhook de `checkout.session.completed`, o Checkout espera até 10 s a resposta do webhook antes de redirecionar (não vale para endpoint de organização).

Não verificado: página de Products e Prices (`lookup_key`, `currency_options`); o efeito exato de `adaptive_pricing.enabled=false` por Session (a doc lida só diz que o Dashboard gerencia); `payment_intent_data.metadata` (parâmetro não lido, resultado da busca só mostra que o objeto existe); limite de tamanho das chaves de `metadata`.
