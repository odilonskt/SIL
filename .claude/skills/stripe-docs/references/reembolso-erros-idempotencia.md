# Reembolso, erros, idempotência e teste

Fontes (lidas em 2026-11-30, via WebFetch):
- https://docs.stripe.com/refunds (pt-BR)
- https://docs.stripe.com/error-handling.md?lang=node
- https://docs.stripe.com/error-low-level.md
- https://docs.stripe.com/api/idempotent_requests
- https://docs.stripe.com/testing (lida só até o caractere 100000 de 144829)

## Reembolso
- API: `POST /v1/refunds` com `payment_intent` (equivale a reembolsar a cobrança) ou `charge`; `amount` inteiro na menor unidade para parcial. Mais de um reembolso por cobrança, mas a soma não passa do valor original.
- Só volta para a forma de pagamento original. A tarifa de processamento original não é devolvida.
- Usa o saldo disponível. Cartão sem saldo fica pendente; outros métodos falham. Pendente por 45 dias sem saldo vira `failed` com `insufficient_funds`.
- Falha: status `failed`, com `failure_reason` e `failure_balance_transaction`; o dinheiro pode levar até 30 dias para voltar ao saldo. Notificação: `refund.failed`.
- `requires_action`: métodos sem reembolso nativo (Konbini, PromptPay, boleto, transferência) pedem os dados bancários ao cliente por e-mail; pode cancelar nesse estado, e se o cliente não responder no prazo vira `failed`.
- Cancelar reembolso de cartão: só pelo Dashboard, até 30 minutos. Pix: reembolso integral ou parcial em até 90 dias, normalmente em minutos, sem cancelamento.
- `charge.refunded` sai também em reembolso parcial; a doc manda ouvir `refund.created` para os detalhes. Mínimo recomendado: monitorar `refund.created`. Outros: `refund.updated`, `refund.failed`.
- Reembolso logo após a cobrança pode virar anulação (reversal): sem crédito separado no extrato. Cliente costuma ver em 5 a 10 dias úteis.
- Cancelar pagamento (não reembolsar): PaymentIntent em `requires_payment_method`, `requires_capture`, `requires_confirmation`, `requires_action` ou `processing` (alguns débitos). Um PaymentIntent que deu certo não cancela.

## Erros (Node)
- O erro do SDK tem `type` (classe), `code`, `doc_url`, `message`, `param`, `requestId` (`req_...`), `statusCode`; `rawType` guarda o tipo bruto da API. Em objetos guardados (`last_payment_error`) o tipo vem cru (`card_error`, `invalid_request_error`): não compare com o nome da classe.
- Classes: `StripeCardError` (pagamento, vale para qualquer método), `StripeInvalidRequestError`, `StripeConnectionError`, `StripeAPIError`, `StripeAuthenticationError`, `StripeIdempotencyError`, `StripePermissionError`, `StripeRateLimitError`, `StripeSignatureVerificationError`.
- Conexão e API: tratar como indeterminado; recuperar o objeto ou esperar o webhook. Autenticação: chave certa e não revogada. Rate limit: recuo exponencial. Idempotência: reuse a chave só em chamadas idênticas.
- `last_payment_error` vazio não prova que nunca falhou: a Stripe o limpa ao atualizar o PaymentIntent.
- Guarde o `requestId` no log; a doc recomenda chave restrita com só as permissões necessárias.

## Idempotência e retentativa
- Cabeçalho `Idempotency-Key`; só `POST` (GET e DELETE ignoram). Até 255 caracteres, V4 UUID sugerido, sem dado sensível.
- A Stripe guarda status e corpo da primeira execução (inclusive `500`) e devolve na repetição, com `Idempotent-Replayed: true`. Chaves podem ser removidas após 24 h; depois disso a chave vira uma requisição nova.
- Se os parâmetros diferem, dá erro. Falha de validação, chave de API inválida, limite de taxa ou conflito concorrente (`409`) não gravam resultado: pode repetir; no `409`, espere e repita com a mesma chave.
- Rede: repita com a mesma chave e os mesmos parâmetros nas primeiras 24 h; depois pare e reconcilie. `5xx`: não use chave nova antes de resolver o resultado original.
- Cabeçalho `Stripe-Should-Retry` (`true`/`false`) orienta a retentativa; o SDK respeita. O SDK pode gerar chave e repetir sozinho (`maxNetworkRetries`; padrão depende da versão: no código do 18.5.0 instalado é 2).
- Ao criar um objeto, ponha um id local em `metadata` para casar o webhook com o seu registro depois de uma reconciliação.
- Códigos HTTP: 400 pedido inválido, 401 sem chave válida, 402 parâmetros válidos mas falhou, 403 sem permissão, 409 conflito, 424 dependência externa, 429 excesso de requisições, 500/502/503/504 erro da Stripe.

## Modo de teste
- Chaves de teste em toda chamada; produção só com chaves live. Nunca use dado de cartão real em teste. Guarde chaves em cofre ou variável de ambiente.
- Cartão: `4242 4242 4242 4242`, validade futura (ex. 12/34), CVC de 3 dígitos. Na API, a doc prefere `pm_card_visa` a número cru.
- Recusas: genérica `4000000000000002`, saldo `4000000000009995`, CVC `4000000000000127`, vencido `4000000000000069`, erro de processamento `4000000000000119`. 3DS obrigatório: `4000002760003184`. Brasil: `4000000760000002` (`pm_card_br`).
- Pix em sandbox: CPF de teste `000.000.000-00`, botão "Simular digitalização"; e-mails especiais simulam pago, expirado ou nunca pago (ver references/brasil-moeda-metodos.md).
- Eventos: ações no sandbox disparam eventos reais; ou use a CLI (`stripe trigger payment_intent.payment_failed`).

Não verificado: lista de códigos de erro (`/error-codes`) e de recusa (`/declines/codes`) não lidas; cartões de reembolso assíncrono e de fraude (Radar); test clocks; boleto em sandbox; a seção de teste da página de testes além do caractere 100000.
