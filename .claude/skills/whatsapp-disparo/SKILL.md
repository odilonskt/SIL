---
name: whatsapp-disparo
description: Disparo de links e imagens por WhatsApp (Cloud API da Meta), Telegram e Discord no SIL — 1:1, template e grupo, com limites e políticas de cada plataforma. Use ao mexer em whatsapp/telegram/discord.publisher.ts, envio de imagem/link, templates, grupos ou webhooks de status.
when_to_use: whatsapp, disparo, envio-imagem, envio-link, template, grupos, webhook-status
version: 1.0
user-invocable: true
model: inherit
allowed-tools: Read, Grep, Glob, Edit, Write, Bash
---

# Disparo de link e imagem no WhatsApp (Cloud API)

## Onde já existe

- `packages/backend/src/modules/automation/publishers/whatsapp.publisher.ts` — hoje só `type: "text"`, `v19.0`.
- Erros padronizados em `publishers/publisher-errors.ts` (`safeFetch`, `httpFailure`, `unconfirmedFailure`…). Reuse; não crie outro cliente HTTP.
- Credencial é JSON `{ phoneNumberId, accessToken, to }` (`parseCredential`). Campo novo (ex.: `recipientType`) = opcional, sem quebrar credenciais salvas.
- Sucesso só com `messages[0].id` (wamid) na resposta. Manter.

## Endpoint e auth

`POST https://graph.facebook.com/<versão>/<PHONE_NUMBER_ID>/messages` + `Authorization: Bearer <token>`.
Suba a versão num lugar só (constante). Token: System User (direto) com `whatsapp_business_messaging` +
`whatsapp_business_management`; trate como string opaca, sem limite de tamanho. Erro `200` no corpo = system user
sem acesso ao WhatsApp account **e** ao Messaging account.

## Payloads

Link (preview do primeiro URL do corpo):
```json
{ "messaging_product": "whatsapp", "recipient_type": "individual", "to": "<E164>",
  "type": "text", "text": { "preview_url": true, "body": "Veja: https://..." } }
```

Imagem por URL pública (HTTPS, JPEG/PNG, ≤5 MB) com legenda (pode conter o link):
```json
{ "messaging_product": "whatsapp", "to": "<E164>", "type": "image",
  "image": { "link": "https://.../foto.jpg", "caption": "Texto + https://..." } }
```
Alternativa: upload em `POST /<PHONE_NUMBER_ID>/media` (multipart `file`, `messaging_product=whatsapp`) → usar `image: { "id": "<MEDIA_ID>" }`.

Grupo: `"recipient_type": "group"`, `"to": "<GROUP_ID>"`. Texto, mídia e template funcionam; **interactive não**. Exige OBA.

**Status do canal (`SOCIAL_CHANNELS.md`):** WhatsApp está "Parcial, não verificada" (só texto, sem grupos). Só Telegram
e Discord podem ser anunciados como publicação automática; não venda WhatsApp assim antes de teste real da Cloud API.

## Regra que decide o tipo (não pule)

- Fora da janela de 24 h (usuário não falou com o número) → **só template** (`type: "template"`, aprovado). Texto/imagem livre falha.
- Disparo de campanha = template de marketing com header de imagem:
```json
{ "type": "template", "template": { "name": "<nome>", "language": { "code": "pt_BR" },
  "components": [
    { "type": "header", "parameters": [{ "type": "image", "image": { "link": "https://..." } }] },
    { "type": "body", "parameters": [{ "type": "text", "text": "..." }] } ] } }
```
- Opt-in do destinatário é obrigatório (política Meta / LGPD). Sem opt-in registrado, não envia: o CLAUDE.md proíbe
  disparo em massa não solicitado e qualquer API não oficial (Baileys, whatsapp-web.js etc.).
- Plano: o `/divulgar` do bot confere `hasAutomationAccess` na abertura **e** logo antes de criar o post (BR-PUB-003; o
  `PlanFeatureGuard` só roda em rota HTTP). Cota e limites passam por `PlanAccessService`. Regra de negócio: skill
  `regras-de-negocio` (cite o `BR-`).

## Limites e retry

- 80 msg/s por número; par (mesmo destinatário) 1 a cada 6 s. Erro `131056` → retry com backoff `4^X` s (X=0,1,2…).
- Erros de grupo: `131041` grupo inexistente, `131020` grupo de 1 membro, `131207` suspenso, `131208` rate limit.
- Disparo em massa vai por fila (BullMQ do módulo automation), nunca loop síncrono no request.

## Webhooks (status/custo)

Campo `messages` → `statuses[]` (`sent|delivered|read|failed`, `pricing.category/type`). Grupos: também assinar
`group_lifecycle_update`, `group_participants_update`, `group_settings_update`, `group_status_update`.
Validar `X-Hub-Signature-256` com o app secret antes de processar.

## Custos (out/2026)

Cobra por mensagem **entregue**. Marketing/utility/auth por template; service (resposta na janela) tem 1.000 grátis/mês por número.
Em grupo, cobra por participante entregue. Brasil: conta em BRL obrigatória até 30/06/2027.

## Telegram (`telegram.publisher.ts`, já envia texto e `sendPhoto` com legenda)

Fonte: core.telegram.org/bots/faq e telegram.org/tos/bot-developers (consultado em 14/11/2026).
- Limites: ~1 msg/s por chat; 20 msg/min por grupo; ~30 msg/s no total (broadcast grátis). Acima disso, 429 com
  `retry_after`: espere esse tempo. Broadcast pago (até 1.000/s) exige 100 mil Stars e 100 mil usuários ativos/mês.
  Alternativa: espalhar o disparo em 8–12 h.
- Arquivo até 50 MB por envio; `photo` por URL pública ou `file_id`.
- Legenda de foto ≤ 1024 caracteres e texto ≤ 4096 (BR-CONT-007). Passou do limite: a API devolve 400 e o publisher
  retorna erro claro, sem retry. Corte ou separe a legenda antes de enviar.
- ToS §5.2(b): proibido spam e mensagem não solicitada; §6.2.5: broadcast só para quem autorizou contato.
- §5.2(f): não contornar rate limit nem usar token de bot de terceiros. §5.2(d)/(h): sem phishing, sem enganar sobre o
  serviço, sem link para produto ilegal ou pirata.
- §4: o bot precisa de uma política de privacidade fácil de achar; §4.3: nada de scraping de grupo ou canal, e dado do
  usuário só com consentimento explícito e revogável; §4.4: dado do usuário criptografado em repouso.
- Mudança operacional relevante: avisar os usuários e oferecer opt-out (fecho do §5.2).

## Discord (`discord.publisher.ts`, webhook com embed e `image.url`)

Fonte de limites: docs.discord.com/developers/topics/rate-limits (14/11/2026).
- Global: 50 req/s por bot. O limite de webhook vale por `webhook_id`. Não fixe números no código: leia
  `X-RateLimit-*` e, no 429, espere `Retry-After`/`retry_after`.
- Webhook que devolve 404 = apagado: pare de usar (marque a conexão como inválida); insistir gera bloqueio.
- 10.000 respostas 401/403/429 em 10 min por IP = ban temporário do Cloudflare. Não repita requisição que já falhou
  por credencial.
- Manter: `allowed_mentions: { parse: [] }` e a validação de host do webhook (SSRF, #28).
- Developer Policy (a página bloqueou o acesso automático; **confira à mão** em support-dev.discord.com): sem spam e
  sem DM não solicitada, uso de dados limitado ao propósito declarado, sem burlar rate limit.

## Checklist ao implementar

1. Estender o publisher (switch por `payload.imageUrl`/link), não criar outro.
2. Teste unitário com `fetch` mockado: corpo enviado (text/image/template) e falha sem `wamid`.
3. Jest com `--maxWorkers=2`.
4. Nunca logar `accessToken` nem telefone completo.
