## Why

`ContentTemplate` (`packages/backend/prisma/schema.prisma:515`) só guarda `userId`, `name`, `body`. A renderização hoje
(`packages/backend/src/modules/content/utils/render-template.ts`, único chamador de produção em
`CampaignsService.runOnce`, `packages/backend/src/modules/campaigns/campaigns.service.ts:179`) aceita qualquer
placeholder `{{algumacoisa}}`: nome desconhecido simplesmente não é substituído e **sobra literal na mensagem
publicada**; variável sem fato (ex.: produto sem preço original) vira string vazia em vez de remover a linha; não há
assinatura por canal, prévia antes de salvar, nem exigência de `{link}`. `content-template-presets.ts` e
`template-facts.ts` usam uma sintaxe de dupla chave com nomes em inglês (`{{productName}}`, `{{price}}`,
`{{originalPrice}}`, `{{discountPercent}}`, `{{couponCode}}`, `{{couponDiscount}}`, `{{couponExpires}}`,
`{{link}}`, `{{marketplace}}`, `{{productDescription}}`) — nenhuma delas é o conjunto fechado pedido na issue `#194`.
DTOs de template (`create-content-template.dto.ts`) não têm `@MaxLength` (`#81`).

Quem sente: o afiliado, cujo texto sai errado por canal (corta, ultrapassa limite, mostra `{{variavel}}` literal ou
"0%" de desconto fantasma) — e o dono da plataforma, por risco de reputação e de regras de publicidade.

## What Changes

- **Conjunto fechado de variáveis** com sintaxe de chave simples e nomes em pt-BR: `{nome}`, `{preco}`,
  `{preco_original}`, `{desconto}`, `{link}`, `{cupom}`, `{validade}`, `{marketplace}`. Isso **substitui** a sintaxe
  `{{productName}}` etc. usada hoje por `render-template.ts`, `content-template-presets.ts` e `template-facts.ts`
  (ver `design.md` D1 para a migração dos dados existentes — presets e `ContentTemplate.body` já salvos).
- Variável fora do conjunto fechado no `body` é **erro de validação ao salvar** (`create`/`update`), 400 com a lista
  de variáveis válidas — nunca vira texto literal em produção.
- Variável sem valor resolvido (ex.: `{desconto}` sem desconto **verificado**, conceito da issue `#184` — **ainda em
  aberto, não implementada**; enquanto isso `{desconto}` nunca tem valor e a linha que a usa é sempre removida) remove
  a **linha inteira** que contém o placeholder, nunca sai vazia nem "0%".
- Novo modelo `ChannelSignature`: assinatura opcional por `userId` + (`connectionId` **ou** `platform`), com
  `@MaxLength` configurável, acrescentada ao fim do texto renderizado; SHALL NOT conter `{link}` nem variáveis de
  preço (`{preco}`, `{preco_original}`, `{desconto}`) no próprio corpo.
- `POST /content-templates/preview`: renderiza um template com um produto real do usuário ou um produto de exemplo,
  por canal, devolvendo `{ text, charCount, warnings[] }` — nunca trunca em silêncio; avisa limite excedido e `{link}`
  ausente.
- Tabela de limite de caracteres por canal, construída do zero (verificado: nenhum publisher em
  `packages/backend/src/modules/automation/publishers/` expõe um limite de corpo hoje — só `NOTION_TITLE_MAX_LENGTH`
  e `WECHAT_TITLE_MAX_LENGTH`, que são limite de **título**, não de corpo). Ver `design.md`.
- Template sem `{link}` é recusado para canais de venda — neste produto (automação de afiliados) todo valor de
  `SocialPlatform` é canal de venda; não há canal "informativo" na lista atual (ver `design.md`).
- Limites por plano (quantidade de templates e de assinaturas) via `PlanAccessService` (novos métodos: nenhuma query
  ad hoc a `Plan`/`Subscription`); `@MaxLength` em todo campo de texto livre dos DTOs (`#81`); `where: { userId }` em
  toda leitura/escrita de `ContentTemplate` e `ChannelSignature`.
- Os valores substituídos passam pelo escape do canal (`#72`) **depois** da substituição — a função de render
  continua devolvendo texto puro (sem HTML-escape embutido); quem escapa é o publisher de cada canal, como `#72` já
  determina.

### Fora de escopo

Linguagem de template com condicionais ou laços; geração de texto por IA (`gerar-copy-ia-por-canal-e-idioma`, que
**depende** desta change para a tabela de limite por canal e para a renderização/escape); UI (fica para uma issue
`[frontend]` futura).

## Capabilities

### New Capabilities

- `content-templates`: variáveis validadas, assinatura por canal, prévia, exigência de `{link}` e limites de plano
  para `ContentTemplate`.

## Impact

- Backend: `packages/backend/src/modules/content/` inteiro (`content-templates.controller.ts`,
  `content-templates.service.ts`, `content-template-presets.ts`, `utils/render-template.ts`,
  `utils/template-facts.ts`, `dto/create-content-template.dto.ts`, novo `dto/preview-content-template.dto.ts`, novo
  serviço/DTO de `ChannelSignature`).
- **Toca `PlanAccessService`** (`packages/backend/src/modules/shared/plan-access/plan-access.service.ts`), que é
  compartilhado por todo o app (links de afiliado, publicações, IA) — extensão aditiva (dois métodos novos), sem
  alterar os existentes.
- **Toca o fluxo de campanha**: `CampaignsService.runOnce` (`packages/backend/src/modules/campaigns/campaigns.service.ts:179`)
  é o único chamador de produção de `renderTemplate`/`templateUsesCoupon` hoje e tem specs existentes
  (`campaigns.service.spec.ts`) que **não podem regredir** — a troca de sintaxe/engine precisa manter o
  comportamento de pular ofertas sem cupom válido e de anexar `AFFILIATE_DISCLOSURE`.
- Schema/migration: `ContentTemplate` sem mudança de coluna; novo modelo `ChannelSignature`; `Plan` ganha duas colunas
  novas (`maxContentTemplates Int?`, `maxChannelSignatures Int?`, nulo = ilimitado, mesmo padrão de
  `maxAffiliateLinksPerMonth`). Migração de dados: `body` de `ContentTemplate` e de `CONTENT_TEMPLATE_PRESETS`
  precisa ser convertido da sintaxe antiga para a nova (ver `design.md` D1 e `tasks.md`).
- Env: nenhuma variável nova.
