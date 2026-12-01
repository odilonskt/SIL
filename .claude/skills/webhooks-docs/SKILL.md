---
name: webhooks-docs
description: Reúne regras oficiais sobre webhooks recebidos (Stripe, Meta/WhatsApp Cloud API, Telegram, Discord, Standard Webhooks) e o que o código do SIL faz em cada rota. Usar ao criar ou revisar rota de webhook, validar assinatura HMAC ou Ed25519 sobre o corpo bruto, tratar replay, idempotência, reentrega, resposta rápida com fila, rotação de segredo, ou ao diferenciar webhook de entrada e de saída (Discord). Pagamento em si fica no agent stripe; fila fica em bullmq-docs.
---

# webhooks-docs (fonte oficial, lida em 2026-11-30)

Leia só a referência da tarefa. Cada arquivo traz URL, data e uma linha "Não verificado".
WebFetch devolve resumo de modelo, não HTML bruto: fatos críticos foram conferidos em segunda página quando possível.

| Tarefa | Referência |
|---|---|
| HMAC sobre corpo bruto, comparação em tempo constante, janela de tempo, replay | references/assinatura-e-replay.md |
| Idempotência por id de evento, ordem, reentrega, 2xx rápido, fila | references/idempotencia-e-fila.md |
| Regra por provedor: Stripe, Meta/WhatsApp, Telegram, Discord (entrada x saída) | references/provedores.md |
| Padrão aberto Standard Webhooks (cabeçalhos, v1/v2a, rotação, retries) | references/standard-webhooks.md |

## 10 armadilhas

1. Verificar sobre o corpo reparseado em vez do bruto invalida a assinatura (até um espaço); em Nest use `rawBody: true` + `@RawBody()`. https://docs.stripe.com/webhooks
2. Assinatura sem checar o timestamp deixa replay passar; Stripe: tolerância padrão de 5 min, e `0` desliga a checagem. https://docs.stripe.com/webhooks
3. Comparar assinatura com `===` vaza por tempo; use comparação em tempo constante. https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md
4. Confiar nas entradas de depuração do `Stripe-Signature` (`secret`, `destination`, `payload`): não são cobertas pelo HMAC; só `t` e `v1` valem. https://docs.stripe.com/webhooks
5. Aceitar só um `v1`/assinatura quebra a rotação: durante a troca (Stripe: até 7 dias) vêm várias; basta uma válida. https://docs.stripe.com/webhooks
6. Processar antes de responder estoura o timeout e gera reentrega; responda 2xx primeiro e jogue o trabalho na fila. https://docs.stripe.com/webhooks
7. Não deduplicar: Stripe, Meta e Telegram reentregam. Registre `event.id` (Stripe), `update_id` (Telegram), o id da mensagem (Meta). https://docs.stripe.com/webhooks e https://core.telegram.org/bots/api#setwebhook
8. Depender da ordem: a Stripe não garante ordem e `created` é em segundos (empata); busque o objeto na API. https://docs.stripe.com/webhooks
9. Discord: responder 200 a assinatura inválida faz o Discord remover a URL; o certo é 401, e o PING (`type: 1`) responde `{ type: 1 }`. https://docs.discord.com/developers/interactions/overview
10. Meta: o GET de verificação devolve o `hub.challenge` em 200; qualquer outro status deixa o endpoint não verificado e nada chega. https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint

## No SIL (conferido em `packages/backend/src/modules`, 2026-11-30)

`main.ts` cria o app com `rawBody: true`: `req.rawBody` existe em toda rota. Rotas públicas usam `@Public()` e `@SkipThrottle` nos dois throttlers.

| Rota | Assinatura | Corpo bruto | Idempotente |
|---|---|---|---|
| `POST payments/webhooks/stripe` | Sim: `constructEvent` do SDK (tempo constante, tolerância `STRIPE_WEBHOOK_TOLERANCE_SECONDS`, padrão 300 s); sem secret ou assinatura inválida: 503/401 | Sim (`@RawBody()`); teto de 256 KB checado antes | Sim: `WebhookEvent` único em `(provider, externalEventId)`, claim atômico e efeitos na mesma transação; falha vira FAILED + erro 5xx para a Stripe reentregar |
| `POST telegram-bot/webhook` | Segredo compartilhado, não HMAC: `x-telegram-bot-api-secret-token` com `timingSafeStringEqual` contra `TELEGRAM_WEBHOOK_SECRET` (32+ chars, obrigatório em produção); inválido: 403, e 429 após 10 falhas por IP em 15 min | Não (`@Body()`); não precisa, não há HMAC | Sim, por `update_id` no Redis (`claimOnce`, TTL 24 h), só após segredo válido; chave liberada se o handler falha; Redis fora = falha aberta (processa de novo) |
| `POST discord-bot/interactions` | Sim: Ed25519 sobre `timestamp + corpo bruto` (`DiscordSignatureVerifier`, `DISCORD_PUBLIC_KEY`); 401 se inválida; PING responde `{ type: 1 }` | Sim (`@RawBody()`) | Não: sem dedupe no controller nem no service (comandos `vincular` e `logs`) |
| `GET auth/google/callback` | Não é webhook: OAuth. `state` + PKCE S256 em cookie httpOnly (`OAuthStateStore`) | n/a | n/a (o `code` é de uso único no Google) |
| tiktok-shop `GET callback` | Não é webhook: OAuth. `state` com HMAC-SHA256 (chave `JWT_SECRET`), `timingSafeEqual`, validade de 10 min | n/a | Não: o `nonce` vai no state mas não é gravado nem consumido; o state vale mais de uma vez dentro dos 10 min |
| `shared/http/egress-guard.ts` | Saída, não recebe: `assertSafeEgressUrl` (só https, sem credencial na URL, bloqueia faixas privadas, loopback e metadata 169.254.x); chamador usa `redirect: 'manual'` | n/a | n/a |

Fatos adicionais:
- Stripe e Telegram processam dentro da requisição (sem fila): o 2xx só sai depois do trabalho. Discord também (a resposta do comando é a resposta HTTP).
- O verificador do Discord aplica também janela de 300 s no `X-Signature-Timestamp`; a página oficial lida não pede isso (extra do SIL).
- Não existe rota de webhook da Meta/WhatsApp Cloud no SIL (nenhum `hub.verify_token` nem `x-hub-signature` no backend); o caminho oficial do WhatsApp é só envio.
- Egress guard: o DNS é checado antes do `fetch` (risco de rebinding, `shortcut` documentado no arquivo).
- Nenhuma rota de webhook do SIL fica sem autenticação; as duas de callback são OAuth, protegidas por `state`.

## Não verificado
- Se `stripe.webhooks.constructEvent` aceita qualquer `v1` quando há dois segredos ativos (a doc manda aceitar; o SDK não foi lido).
- Retenção da Meta: Graph API diz 36 horas, páginas do WhatsApp Cloud dizem 7 dias; divergência não resolvida.
- Se a Meta calcula `X-Hub-Signature-256` sobre bytes brutos ou JSON escapado (a página não diz; assuma bruto).
- Tempo máximo de resposta do Telegram e nº exato de tentativas ("reasonable number").
- Ordem dos eventos Stripe dentro de `applyStripeEvent` e se o handler do Telegram tolera `update_id` fora de ordem.
- Fontes secundárias: nenhuma usada como regra.
