---
name: whatsapp-disparo
disable-model-invocation: true
description: Disparo de links e imagens por WhatsApp (Cloud API da Meta), Telegram e Discord no SIL — 1:1, template e grupo, com limites e políticas de cada plataforma. Use ao mexer em whatsapp/telegram/discord.publisher.ts, envio de imagem/link, templates, grupos ou webhooks de status.
when_to_use: whatsapp, disparo, envio-imagem, envio-link, template, grupos, webhook-status
version: 1.1
user-invocable: true
model: inherit
allowed-tools: Read, Grep, Glob, Edit, Write, Bash
---

# Disparo de link e imagem no WhatsApp (Cloud API)

> Grupos por QR Code (Baileys), monitor de ofertas e limites anti-banimento: skill `canais-whatsapp`. Esta cobre a Cloud API oficial, Telegram e Discord. Leia só a seção do canal.

## Onde já existe

- `packages/backend/src/modules/automation/publishers/whatsapp.publisher.ts` — hoje só `type: "text"`, `v19.0`.
- Erros padronizados em `publishers/publisher-errors.ts` (`safeFetch`, `httpFailure`, `unconfirmedFailure`…). Reuse; não crie outro cliente HTTP.
- Credencial é JSON `{ phoneNumberId, accessToken, to }` (`parseCredential`). Campo novo (ex.: `recipientType`) = opcional, sem quebrar credenciais salvas.
- Sucesso só com `messages[0].id` (wamid) na resposta. Manter.

## Endpoint e auth

`POST https://graph.facebook.com/<versão>/<PHONE_NUMBER_ID>/messages` + `Authorization: Bearer <token>`.
Suba a versão num lugar só (constante). Token de sistema: crie um system user e conceda as permissões
`whatsapp_business_messaging` (enviar mensagens e receber webhooks de mensagem e de status) e
`whatsapp_business_management` (metadados da conta, templates). A Meta diz "in general, you will need" as duas;
trate o token como string opaca, sem limite de tamanho. Erro `200`: sem token (a API responde "Provide valid app ID")
em alguns GET, ou app sem Advanced access na permissão (ex.: `whatsapp_business_management` em conta que não é do
negócio). A versão 1.0 desta skill associava o `200` a "system user sem acesso às duas contas": isso não consta
na documentação lida e foi removido.

## Payloads

Link com pré-visualização (`preview_url: true`; a página não diz que vale só para o primeiro link do corpo):
```json
{ "messaging_product": "whatsapp", "recipient_type": "individual", "to": "<E164>",
  "type": "text", "text": { "preview_url": true, "body": "Veja: https://..." } }
```

Imagem por URL pública, com legenda (JPEG, PNG e WebP estático até 5 MB; lado máximo 4.096 px; legenda até 1.024
caracteres). A página diz só "URL of the media asset hosted on your public server": usar HTTPS é regra nossa, não
da Meta, e ela não diz se um link na legenda gera pré-visualização:
```json
{ "messaging_product": "whatsapp", "to": "<E164>", "type": "image",
  "image": { "link": "https://.../foto.jpg", "caption": "Texto + https://..." } }
```
Alternativa: upload em `POST /<PHONE_NUMBER_ID>/media` (multipart `file`, `messaging_product=whatsapp`) → usar `image: { "id": "<MEDIA_ID>" }`.

Grupo (Groups API): mesmo endpoint, com `"recipient_type": "group"` e `"to": "<GROUP_ID>"`. Texto, mídia e template
funcionam; **interactive não**. Antes de implementar qualquer coisa de grupo, leia a seção "Grupos" abaixo: o teto é
de 8 participantes e o grupo precisa ter sido criado pela própria API.

## Grupos (Groups API): limites que decidem o produto

Verificado em 2026-11-14 nas páginas oficiais `whatsapp/groups`, `groups/get-started`, `groups/groups-messaging`,
`groups/reference`, `groups/pricing` e `groups/webhooks` (lista completa no fim). Resumo para o projeto em
`docs/WHATSAPP_LIMITES.md` (está na `develop`; chega à `main` no próximo merge).

- **Quem pode:** conta Official Business Account (OBA), número na Cloud API. Não vale para número do app WhatsApp
  Business nem para Multi-solution Conversations.
- **Tamanho:** no máximo **8 participantes** por grupo, 10.000 grupos por número, 1 empresa da Cloud API por grupo.
- **Entrada só por convite:** a empresa cria o grupo (`POST /<PHONE_NUMBER_ID>/groups`), recebe o `invite_link` no
  webhook `group_lifecycle_update` e o envia por template "Group invite link" (categoria utility, aprovação em até 24 h).
  Não dá para adicionar participantes direto.
- **Grupo que já existe:** as páginas documentam criar grupo e convidar, e **não documentam entrar em grupo criado
  por pessoas**. Não é prova de que seja impossível, mas não prometa isso ao usuário. Para os grupos de divulgação que
  o afiliado já administra (em geral grandes), o caminho do projeto é o modo assistido (`WHATSAPP_ASSISTED`, link
  `wa.me`, #176). Nunca automação não oficial.
- **Número de teste ou sandbox:** as páginas não dizem se grupos funcionam nele. Não assuma.
- **Não suportado em grupo:** interactive, commerce, auth, ligação, mensagem temporária, visualização única; **não
  dá para editar nem apagar** mensagem enviada. Fixar mensagem é suportado (até 3 fixadas, 1 a 30 dias).
- **Webhooks:** campos `group_lifecycle_update`, `group_participants_update`, `group_settings_update`,
  `group_status_update` e `messages`. Identifique participante por `user_id`: o `wa_id` pode vir omitido quando o
  telefone não está disponível. O status de mensagem de grupo vem **agregado** em `statuses[]`, com
  `recipient_type: "group"` e `recipient_participant_user_id`; um webhook refere-se a um só grupo e a um só status.
- **Erros específicos de grupo:** a versão 1.0 listava 131041, 131020, 131207 e 131208. Esses códigos **não constam**
  na tabela de erros da Meta que li (nem há ali uma seção de grupos), então foram removidos. Ao implementar, leia a
  referência da Groups API e teste com um grupo real.

**Status do canal (`SOCIAL_CHANNELS.md`):** WhatsApp está "Parcial, não verificada" (só texto, sem grupos). Só Telegram
e Discord podem ser anunciados como publicação automática; não venda WhatsApp assim antes de teste real da Cloud API.

## Regra que decide o tipo (não pule)

- Fora da janela de 24 h (usuário não falou com o número) → **só template** (`type: "template"`, aprovado). Texto/imagem
  livre falha com o erro `131047` ("More than 24 hours have passed since the recipient last replied"). Em grupo, a
  mensagem de qualquer participante abre a janela para o grupo inteiro.
- Disparo de campanha = template de marketing com header de imagem:
```json
{ "type": "template", "template": { "name": "<nome>", "language": { "code": "pt_BR" },
  "components": [
    { "type": "header", "parameters": [{ "type": "image", "image": { "link": "https://..." } }] },
    { "type": "body", "parameters": [{ "type": "text", "text": "..." }] } ] } }
```
- Opt-in do destinatário é obrigatório (política Meta / LGPD). Sem opt-in registrado, não envia: o CLAUDE.md proíbe
  disparo em massa não solicitado. Este fluxo usa só a Cloud API; grupos por QR Code (Baileys) são o módulo `zapi`.
- Plano: o `/divulgar` do bot confere `hasAutomationAccess` na abertura **e** logo antes de criar o post (BR-PUB-003; o
  `PlanFeatureGuard` só roda em rota HTTP). Cota e limites passam por `PlanAccessService`. Regra de negócio: skill
  `regras-de-negocio` (cite o `BR-`).

## Limites e retry

- **Vazão:** 80 msg/s por número por padrão, e sobe automaticamente para 1.000 msg/s se o número for elegível (conta
  de mensagens ilimitada, 100 mil ou mais destinatários únicos fora da janela em 24 h, qualidade `YELLOW` ou melhor).
  Durante a subida o número fica indisponível e a API devolve `131057`.
- **Par (mesmo destinatário):** 1 mensagem a cada 6 s, com rajada de até 45 em 6 s que empresta da cota futura.
  Erro `131056`: esperar e tentar de novo com backoff `4^X` s (X=0,1,2…).
- Disparo em massa vai por fila (BullMQ do módulo automation), nunca loop síncrono no request.

## Webhooks (status/custo)

Campo `messages` → `statuses[]` (`sent|delivered|read|failed`, `pricing.category/type`). Grupos: também assinar
`group_lifecycle_update`, `group_participants_update`, `group_settings_update`, `group_status_update` (detalhes na
seção "Grupos"). Em grupo, o `pricing` vem em pelo menos um dos webhooks `delivered` ou `read` de uma mensagem
cobrada, não em todos, com `pricing_model: "PMP"` e categoria `group_marketing`, `group_utility` ou `group_service`.
Validar `X-Hub-Signature-256` com o app secret antes de processar: é a prática padrão de webhooks da Meta, mas as
páginas de webhooks de grupo não tratam disso, então confirme na documentação geral de webhooks ao implementar.

## Custos (valem desde 01/10/2026; verificado em 2026-11-14)

Cobra por mensagem **entregue**, nunca por enviada. Marketing, utility e auth por template; mensagem de serviço
(resposta na janela, sem template) tem **1.000 entregas grátis por mês por número**.

Em grupo, a Meta cobra "each time a billable message is delivered to someone in the group": um template de
marketing para um grupo de 5 entregue a todos são 5 cobranças. Detalhes (página `groups/pricing`):

- Tarifa igual à do 1:1; utility de grupo **não** tem desconto por volume. Valores por moeda estão nas tabelas da
  página geral de preços (USD, BRL, EUR etc.), que não reproduzimos aqui.
- Categorias: `group_marketing` (template de marketing), `group_utility` (template de utility) e `group_service`
  (mensagem sem template). Desde 01/10/2026 `group_service` também é cobrada depois do tier gratuito.
- O tier gratuito de 1.000 é compartilhado com o 1:1 do mesmo número; cada envio a grupo consome 1 por destinatário
  entregue.
- Opt-in: só envie a quem optou por receber (política Meta e LGPD).
- **Não verificado:** se o template "Group invite link" é cobrado (a página de preço não diz). A versão 1.0 afirmava
  "conta em BRL obrigatória até 30/06/2027"; não achei isso em nenhuma página lida (a página geral de preços foi lida
  só em parte), então foi removido. Confirme na página de preços antes de afirmar.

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

## Fontes e o que não foi verificado (2026-11-14)

Páginas oficiais lidas (developers.facebook.com/documentation/business-messaging/whatsapp/): `groups`,
`groups/get-started`, `groups/groups-messaging`, `groups/reference`, `groups/pricing`, `groups/webhooks`, `pricing`,
`support/error-codes`, `messages/send-messages`, `messages/image-messages`, `about-the-platform`, `throughput`,
`permissions`.

Não verificado: entrada em grupo já existente (as páginas não dizem), grupos com número de teste, cobrança do template
de convite, valores em reais, validação de `X-Hub-Signature-256` para grupos, e os códigos de erro específicos de
grupo. A parte final da página geral de preços foi lida só por resumo.
