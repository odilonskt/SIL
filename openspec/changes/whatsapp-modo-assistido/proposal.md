## Why

O afiliado divulga ofertas nos grupos de WhatsApp que já administra, e o mercado vende "publicar em 10 grupos com 1
clique". O nosso `WhatsAppPublisher` (`automation/publishers/whatsapp.publisher.ts`) usa a Cloud API oficial e envia
para **um número** (`cred.to`). A API oficial não alcança os grupos do afiliado: a Groups API da Meta só opera grupos
criados pela própria empresa, com até 8 participantes, entrada por convite e conta OBA (ver `design.md`, D1). Quem
promete mais que isso usa automação do WhatsApp Web, que viola os termos e leva ao banimento do número. A regra do repo
proíbe construir esse contorno: temos de registrar o limite e entregar o melhor caminho permitido.

Issue: #176.

## What Changes

- **Página de docs `docs/WHATSAPP_LIMITES.md`** com a tabela "pode / não pode / depende" da API oficial (um número,
  grupos, canais), fontes e data de verificação, linkada em `docs/README.md`.
- **Regra registrada** em `packages/backend/CLAUDE.md` e na página de docs: nenhuma biblioteca ou serviço de
  automação não oficial do WhatsApp (whatsapp-web.js, Baileys, venom, WPPConnect, WAHA, Whapi e afins) entra no
  projeto.
- **Conexão "WhatsApp (envio assistido)":** nova plataforma `WHATSAPP_ASSISTED`. A conexão tem só um rótulo (ex.:
  "Grupo Ofertas Tech") e nenhuma credencial. O publisher dela não chama API nenhuma.
- **Destino assistido:** ao disparar um post, o destino `WHATSAPP_ASSISTED` não vira `SENT`. Vira `ASSISTED`
  (novo valor de `SalesPostStatus`), e a API expõe o texto final, com o link rastreável daquele destino, e o deep
  link oficial `https://wa.me/?text=<texto codificado>`. O link abre o WhatsApp do próprio usuário para ele escolher
  o grupo e enviar.
- **Confirmação explícita:** `POST /automation/posts/:id/targets/:targetId/confirm-sent` move o destino de
  `ASSISTED` para `SENT` (compare-and-set, só o dono). O post só fecha como `SENT` quando todos os destinos estão
  `SENT`; enquanto houver destino assistido pendente, o post fica `ASSISTED`.
- **Fora, por decisão:** publisher para a Groups API (não serve ao caso, D1) e publicação em canais do WhatsApp
  (não há API oficial).

## Capabilities

### New Capabilities

- `whatsapp-assisted-delivery`: destino de WhatsApp sem cobertura da API oficial, com mensagem pronta, deep link
  `wa.me` e confirmação do usuário.

### Modified Capabilities

- `sales-post-lifecycle`: novo estado "assistido" (aguardando o envio manual confirmado pelo dono).

## Impact

- **Schema:** `SocialPlatform` ganha `WHATSAPP_ASSISTED`; `SalesPostStatus` ganha `ASSISTED`. A migration é
  expand-only (`ALTER TYPE ... ADD VALUE`) e passa pelo agente `migrations`.
- **Código:** `sales-post-transitions.ts`, `sales-posts.service.ts` (`dispatch` e o novo `confirmAssistedSent`),
  `sales-posts.controller.ts`, `publishers/` (novo `whatsapp-assisted.publisher.ts` e `SocialPublishResult.assisted`),
  `publisher-registry.service.ts` e `content/channel-char-limits.ts` (os dois `Record<SocialPlatform, …>` exaustivos).
- **Frontend:** respostas passam a trazer `WHATSAPP_ASSISTED` e `ASSISTED`. A tela (criar a conexão, botões "Abrir no
  WhatsApp", "Copiar" e "Já enviei") fica numa issue `[frontend]` separada. Até ela entrar, o valor aparece cru.
- **Cota:** um destino assistido conta como publicação na cota do plano (combinado com a spec da #63).
- **Dependências:** #72 (escape por canal; o texto do `wa.me` é texto puro, sem HTML), #67 (transições atômicas, já
  na `develop`), #124 (ciclo de vida).
