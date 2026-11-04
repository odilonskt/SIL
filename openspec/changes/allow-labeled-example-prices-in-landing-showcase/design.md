## Context

A Landing proíbe preço e alegações por duas camadas que existem hoje:

- `src/i18n/messages.test.ts`: `FORBIDDEN_CLAIMS` (`avalia|reseña|reviews?|#1|aggregateRating|"@type": "Review"|R$ <dígito>|US$ <dígito>`)
  aplicada aos namespaces da Landing (incluindo `Showcase`) nos 7 idiomas e aos `components/home/*.tsx`. A varredura de
  fontes lê só `components/home/*.tsx`: **não cobre** `components/products/offer-showcase-card.tsx` nem `showcase-offers.ts`.
- `src/app/minimal-ui-source.test.ts`: limita seções, magicui e padrões visuais (gradiente, sombra, hex, cor numerada...).
  Ele **não** barra preço nem alegação; esta change só precisa que ele continue verde.

O card de exemplo é usado no herói e em `components/products/products-list.tsx`. Hoje `offer-showcase-card.test.tsx`
afirma que o card nunca tem `R$`/`US$`.

## Decisões

- **Exceção estreita, guarda intacta.** O valor é formatado em runtime (`Intl.NumberFormat`) a partir de `number`, então
  não existe literal `R$ <dígito>` em lugar nenhum e `FORBIDDEN_CLAIMS` passa sem alteração. Alternativas descartadas:
  (a) afrouxar `FORBIDDEN_CLAIMS` para o namespace `Showcase` (enfraquece a guarda para todo texto novo); (b) guardar o
  valor como texto pronto nas mensagens ou em `showcase-offers.ts` (vira literal, exige exceção e não acompanha o idioma).
- **Cobrir a lacuna da varredura.** Como `components/home/*.tsx` não inclui o card, o teste do card passa a ler a fonte do
  card e `showcase-offers.ts` e a exigir ausência de literal de moeda. Sem isso a regra "nunca literal" não seria verificada.
- **`ADDED`, não `MODIFIED`.** A capability `landing-conversion` ainda não está em `openspec/specs/` (só como delta em
  `landing-conversao-apple`, 17/25 tarefas). Um `MODIFIED` falharia no arquivamento se esta change fosse arquivada antes.
  Os nomes dos requisitos aqui são distintos, então a ordem dos arquivamentos não importa. Não há contradição com
  `landing-conversao-apple`: "Planos sem preço hardcoded" proíbe `R$ \d` fora de `demo-offers.ts` e, como não há mais
  literal, o cenário continua verdadeiro; "Ofertas de exemplo rotuladas" proíbe preço real, e o preço aqui é ilustrativo.
- **Números derivados, uma única fonte.** `showcase-offers.ts` guarda `originalPrice`, `price`, `pixPrice` e `installments`
  (`number`) e o card calcula desconto e parcela. `groupDiscountPct` sai dos dados (hoje seria um segundo número que pode
  divergir dos preços); o selo "-{pct}% com grupo" passa a usar o percentual derivado. Premissa: o valor riscado é o
  "sem grupo" e o atual é o "com grupo", mantendo o sentido do selo e de "Sem grupo: sem desconto". Os testes que hoje leem
  `groupDiscountPct` mudam primeiro.
- **Formatação.** Reusar o padrão de `formatPlanPrice(locale, cents)` (`components/pricing/pricing-matrix.tsx`), que já usa
  `Intl.NumberFormat(locale, { style: "currency", currency: "BRL" })`. Ele fixa BRL e recebe centavos; o card precisa de
  moeda variável para oferta real e o contrato de #288 usa unidade monetária. Então o executor cria no máximo um helper
  pequeno com moeda como parâmetro (padrão `BRL`) e o reutiliza no card; não duplica a lógica em dois lugares.
- **"Chance de venda" é faixa, não percentual** (premissa; o pedido não deu número). Segue a regra de "nenhum número de
  vendas": `low|mid|high` → "Baixa/Média/Alta". Se o dono quiser percentual, é outra decisão (vira alegação numérica) e
  reabre esta spec.
- **Link curto não clicável.** Texto, sem `<a>`. `.exemplo` não é TLD reservado pela RFC 2606 (`.example` é); como nunca vira
  link, não há navegação para um domínio que um dia possa ser delegado. Preferir `.example` ao escolher o texto, mas os dois
  passam no cenário. Usar domínio neutro (ex.: `go.example/fone01`), sem sugerir domínio próprio ainda não registrado.
- **Sem concorrente.** "Concorrente" = outra ferramenta de automação de afiliados (a landing de referência da change
  `landing-conversao-apple`). Logos de marketplaces integrados (`/logos/marketplaces/`) já estão na vitrine e na seção Lojas e
  não são concorrentes. O teste checa o que é verificável sem nomear ninguém: imagens locais, nomes genéricos vindos de
  `Showcase.offers.*`, único `href` do card igual a `/register`.
- **`isExample`.** O pedido é preparar a troca por ofertas reais. O custo agora é pequeno: um booleano nos dados e uma
  condição no card; o ramo `false` é coberto por fixture. Selo e aviso saem junto e o preço real vem só das props alimentadas
  pelo backend. #289 pretende ter `offers-section.tsx` própria e deixa `OfferShowcaseCard` e a página de produtos fora de
  escopo; então o ramo `false` pode nunca rodar em produção por aqui, e tudo bem: ele é o contrato que impede um card real
  rotulado "Exemplo" ou um card de exemplo sem rótulo.

## Riscos

- **Bloco Planos já mostra preço real.** `plans-section.tsx` renderiza `StartingPrice` ("A partir de", lido de
  `GET /payments/plans` em runtime). Isso é preço real, não ilustrativo, e não muda aqui; por isso o requisito fala em "valor
  ilustrativo ou digitado" fora do card e o cenário de herói não olha o bloco Planos. Se o dono quiser "nenhum valor em moeda
  em outra seção, nem real", o "A partir de" teria de sair (decisão separada, fora desta change).
- **Árvore suja.** `offer-showcase-card.tsx`, o teste, `showcase-offers.ts`, `hero-section.tsx`, `messages/*.json` e
  `messages.test.ts` têm edições não commitadas de outra frente (o git status mostra `M`). Aplicar esta change depois que
  elas entrarem, ou sobre elas, sem reverter nada.
- **Percepção de promessa.** "Chance de venda: Alta" ao lado de preço pode soar como promessa mesmo com o aviso. Mitigação: o
  aviso fica dentro do card, visível, em todo idioma, e a faixa nunca é número.
- **RTL.** Moeda e link curto misturados com texto árabe embaralham; por isso `dir="ltr"`/`<bdi>` é requisito.
- **Tradução.** es, ja, ko, zh e ar são escritas pelo agente e ficam sinalizadas para revisão nativa (mesma prática de
  `landing-conversao-apple`).

## Ordem

Testes (card e mensagens) falhando, depois dados, card, mensagens nos 7 idiomas, e por fim os guardas e o axe da Landing.
Sem migração, sem backend.
