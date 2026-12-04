# Idempotência, ordem, reentrega e resposta rápida

Fontes lidas em 2026-11-30: https://docs.stripe.com/webhooks ; https://developers.facebook.com/docs/graph-api/webhooks/getting-started ; https://developers.facebook.com/docs/whatsapp/cloud-api/guides/set-up-webhooks ; https://core.telegram.org/bots/api#setwebhook ; https://docs.discord.com/developers/events/webhook-events ; spec Standard Webhooks (github.com/standard-webhooks).

## Idempotência
- Chave: id do evento do provedor. Stripe: `event.id` ("registre os IDs de evento que você processou"); em alguns casos há dois Events para o mesmo fato: use `data.object.id` + `event.type`. Standard Webhooks: `webhook-id`, igual em todas as retentativas. Telegram: `update_id`. Meta: sem id único documentado nas páginas lidas; deduplique pelo id da mensagem do payload (não verificado).
- Gravar a chave e aplicar os efeitos de forma atômica (mesma transação, unique `(provider, eventId)`), senão duas entregas simultâneas passam.
- Falha no processamento: devolva 5xx e desfaça a marca (ou marque FAILED), para a reentrega valer. Duplicata já tratada: devolva 2xx para o provedor parar.
- Redis `SET NX EX` serve para dedupe leve, mas fora do ar vira falha aberta ou fechada: decida (o SIL do Telegram falha aberta).
- Não use `created` do Stripe para saber se já processou: é em segundos e empata.

## Ordem
- Stripe: não garante ordem (ex.: `invoice.paid` antes de `customer.subscription.created`). Não dependa da ordem; busque o objeto atual na API.
- Discord Webhook Events: "não são realtime nem garantidos em ordem".
- Telegram: `update_id` cresce em sequência e permite ignorar repetidos ou reordenar.

## Reentrega (o que cada provedor faz)
| Provedor | Regra lida |
|---|---|
| Stripe | produção: até 3 dias com atraso exponencial; sandbox: 3 tentativas em poucas horas; reenvio manual por 15 dias no Dashboard e 30 pela CLI; 3xx conta como falha |
| Meta (Graph API) | não-200: imediato e depois com frequência decrescente por 36 horas |
| Meta (WhatsApp Cloud) | não-200: retentativas por até 7 dias; payload até 3 MB; lote de até 1000 |
| Telegram | não-2xx: repete e desiste após "um número razoável"; guarda não entregues por no máximo 24 h |
| Discord Webhook Events | 204 em até 3 s; senão backoff exponencial por até 10 min; falhas demais = Discord para e avisa por e-mail |
| Standard Webhooks | 2xx ok; 3xx falha; 410 desativa; 429/502/504 reduz ritmo; respeitar `retry-after`; timeout sugerido 15 a 30 s; ~75 h no exemplo |

## 2xx rápido e fila
- Stripe: "Retorna rapidamente um código 2xx antes de qualquer lógica complexa"; e "configure seu gerenciador para processar eventos com uma fila assíncrona" (picos no início do mês). Timeout de entrega é falha.
- Padrão: validar assinatura, gravar o evento (dedupe), enfileirar, responder 2xx; o worker aplica os efeitos de forma idempotente (BullMQ reentrega: ver skill bullmq-docs).
- Discord interações: resposta inicial em até 3 s, ou resposta diferida (tipo 5) e follow-up em até 15 min com o token da interação (https://docs.discord.com/developers/interactions/receiving-and-responding).
- Ouvir só os tipos de evento necessários (Stripe).

## Não verificado
- Nº exato de tentativas do Telegram e o timeout de resposta dele.
- Id de deduplicação oficial da Meta.
- Divergência 36 h (Graph API) x 7 dias (WhatsApp Cloud): duas páginas oficiais, não resolvida.
