# Regra oficial por provedor

Todas lidas em 2026-11-30 (WebFetch, resumo de modelo; fato crítico conferido em segunda página quando possível).

## Stripe (https://docs.stripe.com/webhooks)
- Cabeçalho `Stripe-Signature`: `t=...,v1=...[,v1=...][,v0=...]`. Mensagem assinada: `t + "." + corpo bruto`; HMAC-SHA256 com o segredo `whsec_` do endpoint. Um segredo por endpoint, e diferente entre teste e produção.
- Use `stripe.webhooks.constructEvent(rawBody, header, secret, tolerance)`; tolerância padrão 300 s.
- 2xx antes da lógica pesada; fila assíncrona; duplicatas por `event.id`; sem garantia de ordem.
- Rotação: "Revogar segredo" no Workbench, expira já ou em até 7 dias; nesse período há uma assinatura `v1` por segredo; aceite se qualquer uma bater.
- IP allowlist (https://docs.stripe.com/ips) é recomendada junto com a assinatura. TLS 1.2 ou 1.3. Até 16 destinos de evento. Rota isenta de CSRF.
- Eventos thin x snapshot: destinos separados; o handler de snapshot lê `data.object`.

## Meta / WhatsApp Cloud API
URLs: https://developers.facebook.com/docs/graph-api/webhooks/getting-started ; https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint ; https://developers.facebook.com/docs/whatsapp/cloud-api/guides/set-up-webhooks
- Handshake GET: `hub.mode=subscribe`, `hub.verify_token`, `hub.challenge`. Confira o token contra o valor guardado e responda 200 com o `hub.challenge` no corpo. Outro status deixa o endpoint não verificado.
- POST: `X-Hub-Signature-256: sha256=<hash>`, HMAC-SHA256 do payload com o App Secret. Responda 200.
- Certificado TLS válido (autoassinado não é aceito); mTLS suportado (CA da Meta, CN `client.webhooks.fbclientcerts.com`), habilitado por aplicação; a Meta troca IPs, então prefira mTLS a allowlist.
- Payload WhatsApp: `object=whatsapp_business_account`, `entry[].changes[].value` com `metadata`, `contacts`, `messages`; identifique usuário pelo BSUID, pois `wa_id`/`from` podem faltar. Só em modo Live chegam alguns webhooks.
- No SIL: sem rota de webhook da Meta; o canal oficial do WhatsApp só envia.

## Telegram Bot API (https://core.telegram.org/bots/api#setwebhook ; https://core.telegram.org/bots/webhooks)
- `setWebhook`: `url` HTTPS, `secret_token` (1 a 256 chars, `A-Za-z0-9_-`), `allowed_updates`, `max_connections` (1 a 100, padrão 40), `drop_pending_updates`, `ip_address`, `certificate`.
- O Telegram manda o `secret_token` no cabeçalho `X-Telegram-Bot-Api-Secret-Token`: é segredo compartilhado, não HMAC; compare em tempo constante.
- Portas 443, 80, 88, 8443. Origem: 149.154.160.0/20 e 91.108.4.0/22 (podem mudar). `getUpdates` e webhook são mutuamente exclusivos.
- `update_id` sequencial: serve para ignorar repetidos. Não entregues ficam no máximo 24 h.

## Discord (docs.discord.com/developers; discord.com/developers redireciona 301)
Dois sentidos, nomes que confundem:
- Webhook de entrada (incoming, tipo 1): URL `/webhooks/{id}/{token}` para POSTAR mensagem num canal; sem bot nem autenticação além do token, então o token é segredo (https://docs.discord.com/developers/resources/webhook). No SIL é saída: `discord.publisher.ts`, protegido por `egress-guard`.
- Webhook de saída do Discord (o que o SIL RECEBE): Interactions Endpoint URL (comandos, componentes; https://docs.discord.com/developers/interactions/overview) e Webhook Events (`APPLICATION_AUTHORIZED`, `ENTITLEMENT_CREATE`...; https://docs.discord.com/developers/events/webhook-events). Interações por HTTP e por Gateway são mutuamente exclusivas.
- Ambos: `X-Signature-Ed25519` + `X-Signature-Timestamp`; verifique `timestamp + corpo bruto` com a chave pública da aplicação; inválida = 401. O Discord testa isso de propósito e remove a URL se falhar.
- Interações: PING (`type: 1`) responde 200 `{ type: 1 }` com Content-Type válido; resposta inicial em 3 s; token da interação vale 15 min; callback por HTTP responde 202 sem corpo.
- Webhook Events: PING `type: 0` responde 204 sem corpo; eventos respondem 204 em 3 s; sem garantia de ordem.

## Não verificado
- Pontos listados no SKILL.md (divergência 36 h x 7 dias da Meta; bytes da assinatura Meta; tentativas do Telegram).
- Conteúdo da página "mTLS" da Meta (só o resumo do link).
