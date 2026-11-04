## Why

O card de oferta de exemplo da vitrine do herói (`components/products/offer-showcase-card.tsx`, dados em
`components/home/showcase-offers.ts`) hoje mostra só desconto de grupo e faixa de vendas. O dono do produto decidiu que
ele deve mostrar também um bloco de preço ilustrativo (valor riscado, valor atual, Pix, parcelas, desconto, link curto de
exemplo e "chance de venda"), porque sem preço o visitante não enxerga o que o produto entrega.

Hoje isso é proibido: o teste do card afirma que `container.textContent` não casa `R$|US$`, e a varredura
`FORBIDDEN_CLAIMS` de `src/i18n/messages.test.ts` barra `R$ <dígito>`, `US$ <dígito>`, avaliações, "#1" e
`Review`/`AggregateRating` nos namespaces da Landing (incluindo `Showcase`) e em `components/home/*.tsx`. A proibição de
preço e de alegações existe por um bom motivo (a Landing não promete o que não comprova), então a mudança precisa ser uma
exceção estreita e verificável, não a retirada da regra. Quem sente o problema: o visitante da Landing (decide sem ver
preço) e quem mantém os guardas (precisa saber exatamente o que continua proibido).

## What Changes

- Permitir valor em moeda **somente dentro do card de oferta de exemplo**, formatado em runtime a partir de números
  (`Intl.NumberFormat`), nunca como literal em mensagens ou fontes; nenhuma outra seção da Landing ganha valor ilustrativo.
- Exigir, no mesmo card, o selo visível "Exemplo" e o aviso visível "Valores ilustrativos, não são ofertas reais"
  (`aria-label` do card inclui "Exemplo"), nos 7 idiomas.
- Manter proibidos número de vendas, avaliação, ranking ("#1"), contagem de usuários e depoimento: o nível de vendas e a
  "chance de venda" são só faixas qualitativas ("Dezenas/Centenas/Milhares por mês"; "Baixa/Média/Alta").
- Link curto de exemplo como texto placeholder que não resolve (TLD `.exemplo`; `.example` também vale), sem `<a>`, e
  sem marca, imagem ou texto de concorrente.
- Preparar a troca pelas ofertas reais (#288 backend, #289 frontend): selo e aviso passam a depender de `isExample`, e
  preço de oferta real só vem da resposta do backend.
- Testes: o teste do card deixa de proibir moeda (passa a exigir selo, aviso e formatação em runtime) e ganha varredura
  de literais na própria fonte do card e de `showcase-offers.ts`, que a varredura de `components/home/*.tsx` não cobre.
- Fora de escopo: preço em qualquer outra seção da Landing; mudar `FORBIDDEN_CLAIMS` ou os tetos de
  `minimal-ui-source.test.ts`; o "A partir de" real do bloco Planos (`starting-price.tsx`, lido de `GET /payments/plans`);
  endpoint, backend ou schema; link curto real ou encurtador; número percentual de "chance de venda"; avaliações,
  depoimentos e JSON-LD de `Review`/`aggregateRating`.

## Capabilities

### New Capabilities
- `landing-conversion`: a capability ainda não está em `openspec/specs/`; ela nasce no arquivamento da change
  `landing-conversao-apple` (ainda aberta, 17/25 tarefas). Esta change só acrescenta requisitos novos a ela, com nomes
  distintos dos de `landing-conversao-apple`, então os dois arquivamentos funcionam em qualquer ordem.

### Modified Capabilities
<!-- nenhuma: os requisitos desta change são ADDED; não há MODIFIED porque a base ainda não existe em openspec/specs/. -->

## Impact

- Código (na fase de apply, não nesta): `packages/frontend/src/components/products/offer-showcase-card.tsx` (e o teste),
  `components/home/showcase-offers.ts`, `messages/{pt,en,es,ja,ko,zh,ar}.json` (namespace `Showcase`),
  `src/i18n/messages.test.ts` (só novos testes, sem alterar `FORBIDDEN_CLAIMS`).
- O card também é usado em `components/products/products-list.tsx` (visão de produtos logada): a mesma regra vale lá,
  pois selo e aviso são do próprio card.
- Sem migração, sem env, sem dependência nova, sem backend.
- Coordenação: `add-home-featured-offers` (#288/#289) troca a vitrine por ofertas reais e diz "sem selo Exemplo" para
  elas; esta change é compatível porque o selo depende de `isExample`. `landing-conversao-apple` ainda cita
  `demo-offers.ts` em "Ofertas de exemplo rotuladas"; o arquivo do carrossel hoje é `showcase-offers.ts` (e
  `demo-offers.ts` segue usado por `publish-demo.tsx`).
