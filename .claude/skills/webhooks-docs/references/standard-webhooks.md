# Standard Webhooks (spec v1.0.0)

Fontes lidas em 2026-11-30: https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md (repositório oficial) e https://standardwebhooks.com/ (site). Projeto aberto, conduzido por comitê técnico (membros citados no site: Zapier, Twilio, Lob, Mux, ngrok, Supabase, Svix, Kong). O site lista "implementações compatíveis" sem dizer o que compatível significa em cada caso: não use isso como prova de que um provedor segue a spec.

## Cabeçalhos
- `webhook-id`: id único do evento, igual em todas as retentativas (chave de idempotência).
- `webhook-timestamp`: inteiro Unix em segundos.
- `webhook-signature`: lista separada por espaço, cada item com prefixo de versão (`v1,<base64>`, `v2a,<base64>`).

## Conteúdo assinado
- Simétrico (v1): `msg_id.timestamp.payload`; HMAC-SHA256 com o segredo, saída base64.
- Assimétrico (v2a): `endpoint_id.msg_id.timestamp.payload`; ed25519 sobre o SHA-256 bruto do conteúdo assinado. O id do endpoint não vai nos cabeçalhos: o produtor o entrega ao criar o endpoint; use o que você recebeu, nunca o da requisição.
- v1a (assimétrico antigo, sem endpoint id): obsoleto.
- Verificar sobre o corpo bruto: "até um espaço sobrando invalida".

## Segredo
Simétrico: 24 a 64 bytes aleatórios em base64, prefixo `whsec_`, único por endpoint. Assimétrico: `whsk_` (privada, em KMS/HSM) e `whpk_` (pública).

## Rotação
O produtor assina com a chave atual e a antiga por um período; as duas assinaturas vão no `webhook-signature`; o consumidor aceita se qualquer uma verificar. Mesma ideia do Stripe (até 7 dias).

## Verificação (consumidor)
Tempo constante no simétrico; checar `webhook-timestamp` numa tolerância (valor não definido pela spec); deduplicar por `webhook-id` (exemplo guarda ~5 min); lista de chaves públicas confiáveis no assimétrico.

## Payload e entrega
- `type` (separado por ponto, ex. `user.created`), `timestamp` ISO 8601 do evento, `data`. Recomendado abaixo de ~20 KB; thin (só ids) ou full.
- 2xx = sucesso; qualquer outro, timeout ou reset = falha; 3xx = falha (atualize a URL); 410 desativa o endpoint; 429/502/504 reduzem o ritmo; honrar `retry-after`; timeout 15 a 30 s; backoff exponencial com jitter por dias (exemplo ~75 h).
- Segurança: HTTPS (assinatura não cifra); prefira assimétrico se você não controla os dois lados; ids de endpoint e de mensagem não controlados pelo usuário e sem `.`; para SSRF na saída use proxy filtrante e workers em subnet privada.

## No SIL
Nenhum provedor atual (Stripe, Telegram, Discord) usa Standard Webhooks; cada um tem formato próprio (ver provedores.md). Use a spec como modelo se o SIL um dia enviar webhooks a clientes (não existe hoje, não verificado em todo o código).

## Não verificado
- Tolerância recomendada (a spec não fixa).
- Quais provedores listados no site realmente implementam v1 completo.
- Versão da spec posterior a 1.0.0 (a página lida diz v1.0.0).
