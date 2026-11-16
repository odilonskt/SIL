## Why

Hoje nenhum caminho de publicação confere o preço nem a disponibilidade do produto antes de enviar: o post sai com o
texto montado no momento em que o rascunho ou a campanha foi criada. Um post com preço velho ou de produto esgotado
engana quem compra, queima a reputação do canal do afiliado e gasta cota do plano à toa. A interface
`MarketplaceProvider.validateProductUrl` já devolve `price`, `originalPrice` e `availability` (todos opcionais), então a
conferência é possível onde a API oficial responde esses campos.

## What Changes

- Antes de publicar um alvo, quando o post tem `affiliateLinkId`, consultar o produto pelo provider do marketplace e
  comparar com o que o post afirma. Não publicar (alvo `FAILED` com mensagem fixa nossa) se o produto estiver
  indisponível; publicar com o preço atual, ou segurar, se o preço mudou além de uma tolerância.
- A conferência é **melhor esforço**: provider sem preço/estoque na resposta, erro de rede, 429 ou timeout NÃO bloqueiam
  a publicação (comportamento de hoje) e ficam registrados no log do bot como "não conferido".
- Respeitar as regras das APIs oficiais já catalogadas (#552: Awin 429, preço original só quando a API devolve): nada
  de scraping, cache curto por URL para não gastar chamadas, sem desconto inventado.
- **Cupom de afiliado (BR-COUP-001):** no mesmo ponto, revalidar o cupom do link na hora do envio. Hoje o compositor e a
  campanha já fazem isso, mas o rascunho aprovado depois do vencimento sai com o texto antigo (restrição de BR-PUB-004).
  A conferência fecha essa lacuna com o comportamento que o dono escolher (ver "Em aberto").
- A tela de Bots passa a mostrar, no log, o motivo de um alvo não publicado por preço ou estoque.

## Capabilities

### New Capabilities
- `prepublish-price-stock-check`: conferência de preço e disponibilidade antes do envio, com falha aberta.

### Modified Capabilities
Nenhuma.

## Impact

- `automation/sales-posts.service.ts` (`dispatch`), `marketplace/` (cache curto e método de consulta), mensagens fixas
  de erro; `docs/business-rules/SOCIAL_CHANNELS.md` (nova regra BR-PUB) e `MARKETPLACES.md`.
- Sem migração. `coupons/coupon-validity.ts` é o filtro único de validade de cupom: reaproveitar, não duplicar.
- Pode consumir a cota `maxMarketplacePreviewsPerMonth`? **Em aberto, decisão do dono:** a checagem
  conta ou não na cota de prévias do plano, e qual a tolerância de variação de preço (percentual); e, para rascunho aprovado depois do vencimento do cupom, ~~recusar ou publicar sem a linha do cupom~~ **resolvido: a aprovação é recusada** (409), já implementado na aprovação do rascunho, porque o rascunho guarda só o texto final. Resta a revalidação no `dispatch` para os demais caminhos.
