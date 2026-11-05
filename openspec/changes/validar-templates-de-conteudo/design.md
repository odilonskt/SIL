## D1 — Migração de sintaxe (`{{nomeIngles}}` → `{nome_pt}`)

Hoje `render-template.ts`, `content-template-presets.ts` e `template-facts.ts` usam chave dupla com nomes em inglês.
A issue `#194` fecha um conjunto diferente, em pt-BR, com chave simples. Como `renderTemplate`/`templateUsesCoupon`
têm **um único chamador de produção** (`CampaignsService.runOnce`), a decisão é **trocar o motor no lugar** (não
manter dois motores paralelos), com uma tabela de tradução 1:1 para a migração de dados:

| Antigo (`{{...}}`)      | Novo (`{...}`)      |
|--------------------------|----------------------|
| `{{productName}}`        | `{nome}`             |
| `{{price}}`               | `{preco}`            |
| `{{originalPrice}}`       | `{preco_original}`   |
| `{{discountPercent}}`     | `{desconto}`         |
| `{{link}}`                 | `{link}`              |
| `{{marketplace}}`          | `{marketplace}`       |
| `{{couponCode}}`           | `{cupom}`              |
| `{{couponExpires}}`        | `{validade}`           |
| `{{productDescription}}`   | **removida** (não está no conjunto fechado da issue; ver abaixo) |
| `{{couponDiscount}}`       | **removida** (sem variável equivalente no conjunto fechado) |

`{{productDescription}}` e `{{couponDiscount}}` não têm par no conjunto fechado de 8 variáveis da issue `#194`. Como a
issue é explícita ("conjunto fechado e documentado"), a decisão é **não** incluí-las: um `ContentTemplate` existente
que as use passa a ter variável desconhecida após a migração. `tasks.md` cobre isso como migração de dados com
log/relatório de templates afetados (não é erro silencioso) — decisão de produto sobre o que fazer com esses
templates específicos fica para quem rodar a migração (ex.: embutir o valor de desconto calculado como texto fixo, ou
pedir para o usuário reescrever).

Alternativa rejeitada: manter os dois motores (antigo para templates já salvos, novo para templates novos). Rejeitada
porque reabriria exatamente o bug que esta change fecha (variável não reconhecida por um dos dois motores vira texto
literal) e dobraria a superfície de teste em `render-template.spec.ts`.

## D2 — Que canais exigem `{link}` ("canais de venda")

Este produto é uma automação de marketing de afiliados (`CLAUDE.md`): toda plataforma em `SocialPlatform`
(`TELEGRAM, DISCORD, WHATSAPP, INSTAGRAM, SAAS_FEED, X, TIKTOK_SHOP, POSTIZ, WECHAT, WEIBO, VK, LINE, NOTION`) existe
para publicar ofertas que gerem clique — não há um canal "institucional" na lista atual. Decisão: **todo canal é
canal de venda**; um template sem `{link}` é recusado para qualquer `platform`/`connectionId` na prévia e no uso em
campanha. Se um canal não comercial for adicionado no futuro, a exceção entra como alteração desta regra, não como
exceção ad hoc no service.

## D3 — Tabela de limite de caracteres por canal (construída do zero)

Verificado: nenhum publisher em `packages/backend/src/modules/automation/publishers/` aplica limite de **corpo**
hoje (só título: `NOTION_TITLE_MAX_LENGTH = 100`, `WECHAT_TITLE_MAX_LENGTH = 64`). A tabela é nova, baseada no limite
documentado publicamente de cada API (valor conservador quando a plataforma não documenta um teto fixo):

| Canal        | Limite (caracteres) | Observação |
|--------------|---------------------|------------|
| X             | 280                 | limite real da API |
| TELEGRAM      | 4096                | `sendMessage`/caption |
| WHATSAPP      | 4096                | Cloud API |
| INSTAGRAM     | 2200                | legenda |
| DISCORD       | 4096                | `embed.description` (payload atual usa embed) |
| LINE          | 5000                | mensagem de texto |
| WECHAT        | 2000                | corpo do artigo (título já tem teto próprio) |
| WEIBO         | 2000                | aproximação (limite varia por tipo de conta) |
| VK            | 4096                | post de wall |
| TIKTOK_SHOP   | 2200                | descrição de produto, aproximação |
| POSTIZ        | 2200                | agregador — usa o menor teto comum entre canais |
| SAAS_FEED     | 4096                | feed interno, sem limite externo real; teto alto de segurança |
| NOTION        | 2000                | corpo de página, aproximação |

Esta tabela vive em um módulo novo e único (`content`, reaproveitado por `preview` e, depois, por
`gerar-copy-ia-por-canal-e-idioma`) — nunca duplicada em dois lugares. Valores aproximados ficam documentados como tal
no código (comentário), revisáveis sem migração (são constantes, não configuração de banco).

## D4 — `ChannelSignature`: conexão específica vs. plataforma

Uma assinatura pode ser amarrada a uma `SocialConnection` específica (`connectionId`) ou a toda uma `platform` do
usuário (`connectionId = null`). Resolução na renderização: **mais específico vence** — se existir assinatura para a
`connectionId` usada no post, usa ela; senão, cai para a assinatura da `platform`; senão, nenhuma. Um usuário não pode
ter duas assinaturas ativas para a mesma `connectionId`, nem duas para a mesma `platform` sem `connectionId`
(constraint única composta). Isso evita ambiguidade sem precisar de prioridade configurável.
