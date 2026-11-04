## ADDED Requirements

### Requirement: Valor em moeda ilustrativo só dentro do card de exemplo
A Landing SHALL exibir valor em moeda ilustrativo somente dentro do card de oferta de exemplo da vitrine do herói
(`components/products/offer-showcase-card.tsx`, dados em `components/home/showcase-offers.ts`). Nenhuma outra seção da
Landing SHALL ter valor em moeda ilustrativo ou digitado.

#### Scenario: Moeda fora do card não existe
- **WHEN** o herói é renderizado em `pt`
- **THEN** todo texto do herói que casa `R\$\s*\d` está dentro de um `article` de oferta de exemplo, e o restante do herói
  (título, descrição, CTAs, garantias, aviso da vitrine) não contém valor em moeda

#### Scenario: Guardas existentes continuam sem edição
- **WHEN** roda `yarn --cwd packages/frontend test offer-showcase-card messages minimal-ui-source`
- **THEN** os três passam, a linha de `FORBIDDEN_CLAIMS` em `src/i18n/messages.test.ts` e o arquivo
  `src/app/minimal-ui-source.test.ts` não aparecem alterados em `git diff` (apenas testes novos podem ser acrescentados a
  `messages.test.ts`)

### Requirement: Valor formatado em runtime, sem literal de moeda
Todo valor em moeda do card SHALL ser formatado em runtime por `Intl.NumberFormat` a partir de dado `number` em unidade
monetária em `showcase-offers.ts`, nunca texto já formatado. O valor SHALL NOT existir como literal com símbolo de moeda
(`R$ <dígito>` ou `US$ <dígito>`) em `messages/*.json`, `showcase-offers.ts`, `offer-showcase-card.tsx` nem
`components/home/*.tsx`.

#### Scenario: Nenhum literal de moeda nas fontes e nas mensagens
- **WHEN** roda `yarn --cwd packages/frontend test messages offer-showcase-card`
- **THEN** a varredura `FORBIDDEN_CLAIMS` de `src/i18n/messages.test.ts` passa nos 7 idiomas sem mudança na sua expressão
  regular, e um teste que lê `offer-showcase-card.tsx` e `showcase-offers.ts` não encontra `R$\s*\d` nem `US$\s*\d`

#### Scenario: Valores iguais ao Intl dos números do dado
- **WHEN** o card de uma oferta de `SHOWCASE_OFFERS` é renderizado em `pt`
- **THEN** cada valor em moeda exibido é igual a `Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })`
  aplicado ao número correspondente do dado

### Requirement: Bloco de preço completo e coerente
O bloco de preço do card SHALL mostrar valor riscado, valor atual, valor no Pix, parcelas e desconto em %. O desconto e o
valor da parcela SHALL ser calculados dos números, nunca digitados, e SHALL ser coerentes: valor atual menor que o riscado
e Pix menor ou igual ao atual.

#### Scenario: Bloco completo
- **WHEN** o card de uma oferta de exemplo é renderizado em `pt`
- **THEN** o card mostra o valor riscado, o valor atual, o valor no Pix, "{n}x de {valor}" e "-{pct}%"

#### Scenario: Números coerentes
- **WHEN** um teste percorre todas as ofertas de `SHOWCASE_OFFERS`
- **THEN** o valor atual é menor que o riscado, o Pix é menor ou igual ao atual, o percentual exibido é igual a
  `Math.round((1 - atual / riscado) * 100)` e o valor da parcela multiplicado por `n` difere do atual em no máximo `n`
  centavos

### Requirement: Selo "Exemplo" e aviso de valores ilustrativos no mesmo card
Todo card de oferta de exemplo SHALL exibir, dentro do próprio card, o selo visível "Exemplo" e o aviso visível "Valores
ilustrativos, não são ofertas reais" (equivalentes nos 7 idiomas, no namespace `Showcase`), e o `aria-label` do `article`
SHALL conter "Exemplo". O selo e o aviso SHALL NOT depender de parágrafo fora do card nem de texto só para leitor de tela, e
a cópia visual decorativa (`decorative`, com `inert` e `aria-hidden`) SHALL exibi-los também.

#### Scenario: Selo e aviso dentro do card
- **WHEN** o card de uma oferta de exemplo é renderizado em `pt`
- **THEN** dentro do `article` há "Exemplo" e "Valores ilustrativos, não são ofertas reais" visíveis (sem `sr-only`, sem
  `hidden`) e o `aria-label` do `article` contém "Exemplo"

#### Scenario: Cópia decorativa também rotulada
- **WHEN** o card é renderizado com `decorative`
- **THEN** o `li` tem `inert` e `aria-hidden="true"` e o `article` ainda contém o selo e o aviso

#### Scenario: Idiomas completos
- **WHEN** roda `yarn --cwd packages/frontend test messages`
- **THEN** as chaves novas do namespace `Showcase` existem, com texto não vazio, em `pt`, `en`, `es`, `ja`, `ko`, `zh` e
  `ar`, com as mesmas chaves de `pt.json`

### Requirement: Sem número de vendas, avaliação, ranking, contagem ou depoimento
O card SHALL NOT exibir número de vendas, avaliação, nota, ranking ("#1"), contagem de usuários nem depoimento. Os únicos
numerais do card SHALL ser os do bloco de preço (valores, número de parcelas e desconto) e os do código do link curto de
exemplo.

#### Scenario: Varredura de alegações no card
- **WHEN** um teste aplica ao texto renderizado do card a parte de alegações de `FORBIDDEN_CLAIMS` (sem o ramo de moeda)
- **THEN** não há "avalia", "reseña", "review" nem "#1", e também não há os termos "depoimento" e "usuários"

### Requirement: Nível de vendas e chance de venda só como faixa qualitativa
O nível de vendas SHALL ser uma das faixas "Dezenas por mês", "Centenas por mês" ou "Milhares por mês" e a "chance de
venda" SHALL ser uma das faixas "Baixa", "Média" ou "Alta", sem percentual nem contagem. Os dados SHALL guardar só o
identificador da faixa (`low`, `mid` ou `high`).

#### Scenario: Faixas e nada mais
- **WHEN** o card de cada oferta de `SHOWCASE_OFFERS` é renderizado em `pt`
- **THEN** o texto do nível de vendas é uma das três faixas, o da chance de venda é "Baixa", "Média" ou "Alta", e nenhum
  dos dois contém dígito nem "%"

### Requirement: Link curto de exemplo não resolvível
O link curto exibido no card SHALL ser texto não interativo (fora de `<a>`, sem foco nem clique) com domínio de TLD que não
resolve, `.exemplo` ou `.example` (reservado pela RFC 2606), e SHALL NOT ser domínio, encurtador ou link de afiliado reais.

#### Scenario: Link curto é texto e não resolve
- **WHEN** o card é renderizado
- **THEN** o texto do link curto casa `^[a-z0-9-]+(\.[a-z0-9-]+)*\.(exemplo|example)/[a-z0-9]+$`, não está dentro de `a`,
  e o único `a` do card tem `href="/register"`

### Requirement: Card sem marca, imagem ou texto de concorrente
O card SHALL NOT conter marca, imagem ou texto de concorrente. Imagens e logos SHALL ser locais (`/demo/` ou
`/logos/marketplaces/`) servidas por `next/image`, sem host remoto nem `data:image`; os nomes de produto SHALL ser
genéricos e vir de `Showcase.offers.*`. Os logos dos marketplaces integrados não são concorrentes.

#### Scenario: Origem das imagens e dos textos
- **WHEN** um teste lê `showcase-offers.ts` e `offer-showcase-card.tsx`
- **THEN** todo `image` e todo `marketplace.logo` começam com `/demo/` ou `/logos/marketplaces/`, não há `http`, `data:image`
  nem `<img` fora de `next/image`, e os nomes de produto vêm só de chaves `Showcase.offers.*`

### Requirement: Bloco de preço legível por leitor de tela e em RTL
O valor riscado SHALL usar `<del>` e ter texto acessível que o identifique como valor original, e o valor atual SHALL ter
texto acessível que o identifique como valor atual. Valores em moeda e o link curto SHALL ser isolados da direção do texto
(`dir="ltr"` ou `<bdi>`), para não embaralhar em `ar`.

#### Scenario: Valor riscado anunciado
- **WHEN** o card é renderizado em `pt`
- **THEN** o valor riscado está em `<del>` e há texto acessível "Valor original" (ou equivalente do namespace `Showcase`)
  associado a ele, e o valor atual tem texto acessível próprio

#### Scenario: Idioma RTL
- **WHEN** o card é renderizado em `ar`
- **THEN** cada valor em moeda e o link curto estão dentro de elemento com `dir="ltr"` ou `<bdi>`

### Requirement: Selo e aviso dependem de `isExample`
Cada oferta recebida pelo card SHALL ter `isExample` booleano, e toda entrada de `SHOWCASE_OFFERS` SHALL ter
`isExample: true`. O selo e o aviso SHALL aparecer se e somente se `isExample` for `true`.

#### Scenario: Oferta de exemplo
- **WHEN** o card recebe uma oferta com `isExample: true`
- **THEN** o selo "Exemplo" e o aviso aparecem

#### Scenario: Dados de exemplo marcados
- **WHEN** um teste percorre `SHOWCASE_OFFERS`
- **THEN** toda entrada tem `isExample === true`

### Requirement: Preço de oferta real só vem do backend
Para oferta real (`isExample: false`), preço, preço original e moeda SHALL vir da resposta do backend
(`GET marketplace/featured-offers`, #288), nunca de `showcase-offers.ts`, e valor riscado e desconto SHALL aparecer só com
preço original maior que o preço. O card SHALL NOT exibir nem inventar no cliente os campos que o contrato do backend não
traz (nível de vendas, chance de venda, link curto, Pix e parcelas).

#### Scenario: Oferta real
- **WHEN** o card recebe uma oferta com `isExample: false`, preço 80, preço original 100 e moeda `BRL`
- **THEN** não há selo "Exemplo" nem aviso, o card mostra o 80 formatado em BRL, o 100 riscado e "-20%", e não mostra
  nível de vendas, chance de venda, link curto, Pix nem parcelas

#### Scenario: Oferta real sem preço original
- **WHEN** o card recebe uma oferta com `isExample: false`, preço 80, sem preço original e moeda `BRL`
- **THEN** o card mostra o 80 formatado em BRL, sem valor riscado e sem percentual
