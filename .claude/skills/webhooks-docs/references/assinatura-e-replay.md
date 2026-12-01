# Assinatura, corpo bruto e replay

Fontes lidas em 2026-11-30: https://docs.stripe.com/webhooks ; https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md ; https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint ; https://docs.discord.com/developers/interactions/overview (discord.com/developers redireciona 301 para docs.discord.com).

## Receita geral (HMAC)
1. Guarde o corpo bruto (Buffer) antes de qualquer parser. Stripe: "Qualquer manipulação no corpo bruto da solicitação causa falha na verificação".
2. Monte a mensagem assinada. Stripe: `timestamp + "." + corpo`. Standard Webhooks: `msg_id.timestamp.payload`.
3. HMAC-SHA256 com o segredo do endpoint.
4. Compare em tempo constante com cada assinatura recebida; basta uma válida.
5. Só depois da assinatura confira a janela do timestamp e rejeite fora dela.
6. Responda 4xx sem detalhe (não devolva payload nem motivo fino).
7. Antes da assinatura, limite o tamanho do corpo (o SIL usa 256 KB na Stripe).

## Janela de tempo e replay
- Stripe: o `t` do `Stripe-Signature` faz parte do conteúdo assinado; as bibliotecas usam tolerância padrão de 5 minutos; "Não use um valor de tolerância de 0" (desliga a recência). Cada reentrega gera novo timestamp e nova assinatura. Manter relógio com NTP.
- Standard Webhooks: confira `webhook-timestamp` contra uma tolerância; a spec não fixa o valor.
- Janela de tempo sozinha não impede replay dentro dela: combine com idempotência por id (ver idempotencia-e-fila.md).
- Discord: a página lida não pede janela de tempo; só pede validar a assinatura de `timestamp + corpo bruto` a cada interação. O SIL acrescenta janela de 300 s por conta própria.

## Entradas do cabeçalho Stripe
`t` (obrigatório), `v1` (HMAC-SHA256, pode repetir), `v0` (só sandbox, ignore). `secret`, `destination` e `payload` são depuração, não cobertas pelo HMAC: nunca autentique com elas. Ignore esquemas diferentes de `v1` (downgrade). Aceite entradas desconhecidas e qualquer ordem.

## Meta
`X-Hub-Signature-256: sha256=<hash>`, HMAC-SHA256 do payload com o App Secret. A validação é descrita como recomendada, não obrigatória; no SIL qualquer endpoint novo deve exigir.

## Ed25519 (Discord, Standard Webhooks v2a)
Discord: verifique `X-Signature-Ed25519` sobre `X-Signature-Timestamp + corpo bruto` com a chave pública da aplicação; inválida = 401. Standard Webhooks v2a: ed25519 sobre o SHA-256 do conteúdo assinado, incluindo o id do endpoint.

## Não verificado
- Bytes brutos ou JSON escapado na assinatura da Meta (a página não diz).
- Folclore de "escape unicode em minúsculas" do payload da Meta: não aparece nas páginas lidas.
- Tolerância "boa" para Standard Webhooks (a spec não define).
