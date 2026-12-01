# Layout, breakpoints, container query e altura de tela

Lido em 2026-11-30. O WebFetch devolve resumo de modelo, não HTML bruto.

Fontes lidas:
- https://web.dev/learn/design/media-queries
- https://web.dev/articles/responsive-web-design-basics
- https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_media_queries/Using_media_queries
- https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries
- https://developer.mozilla.org/en-US/docs/Web/CSS/length
- https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes (Google; diz que compact, medium e expanded são os do M3)

Fontes só por resumo de busca (a página não carregou no WebFetch; ver "Não verificado"):
- https://m3.material.io/foundations/layout/applying-layout
- https://www.gov.br/ds/fundamentos-visuais/grid
- https://next-ds.estaleiro.serpro.gov.br/fundamentos/grid (GOV.BR V4)

## Breakpoints de referência (fato)

| Sistema | Faixas | Fonte lida |
|---|---|---|
| Material 3 / Android, largura | compact < 600 dp; medium 600 a < 840; expanded 840 a < 1200; large 1200 a < 1600; extra-large >= 1600 | developer.android.com (lida). O M3 só traz compact, medium e expanded; large e extra-large "foram acrescentados" |
| Tailwind 4 (rem) | sm 40rem (640 px), md 48rem (768), lg 64rem (1024), xl 80rem (1280), 2xl 96rem (1536) | `tailwind-docs/references/variantes-dark-responsivo-rtl.md` |
| GOV.BR | 0, 576, 992, 1280, 1600 px (celular, tablet, desktop, TV); grades de 4, 8 e 12 colunas; V4: 4 colunas até 991, 8 de 992 a 1279, 12 de 1280 | resumo de busca, não a página |

- Os três não coincidem. O SIL usa os do Tailwind. Não reescreva os breakpoints para casar com M3 ou GOV.BR; use-os como referência de faixa (celular, tablet, desktop).
- web.dev: "Don't define breakpoints based on device classes"; comece pelo menor e adicione um breakpoint onde o layout quebra. Para texto, acrescente quando o bloco passa de cerca de 10 palavras por linha.
- web.dev: qualquer unidade de comprimento vale em media query; para conteúdo de texto, `em` ou `ch` fazem sentido; pixel para conteúdo de imagem.
- Android: a classe de tela é do espaço da janela, não do aparelho; ela muda com rotação e multitarefa. Não decida por "é tablet".
- Android: se o layout do celular existe, otimize primeiro o expanded e depois decida o medium.

## Grade e colunas

- Base 4 ou 8: ver references/espacamento-e-escala.md.
- Margens e colunas do M3 por classe de tela: Não verificado (a página não carregou). Não cite número do M3 para margem.
- GOV.BR: a página relata gutters e margens (16 e 8 px na grade de 4 colunas; 24 e 40 px nas de 8 e 12), mas o resumo de busca da V4 diz que são tokens por tela, sem valor fixo. Divergência: Não verificado.

## Media query ou container query

- Sintaxe de faixa: `@media (width >= 600px)`, `(30em <= width <= 50em)`; `<` e `>` excluem o valor (MDN Using media queries).
- Preferências e capacidades: `@media (hover: hover)`, `not (hover)`, `pointer`, `any-pointer`; use para trocar comportamento de toque, não largura (MDN).
- Container query (MDN): declare `container-type: inline-size` (ou `size`) no pai; `@container (width > 700px)` vale para o ancestral mais próximo com contexto, ou nomeado (`container: sidebar / inline-size`). Unidades `cqw`, `cqh`, `cqi`, `cqb`, `cqmin`, `cqmax`; sem contêiner elegível caem para `sv*`.
- Regra de uso (MDN): contêiner para componente reaproveitado (cartão, widget, navegação) que depende do espaço em que está; media query para a estrutura da página e preferências (`prefers-color-scheme`).
- Cuidado (MDN): `container-type` aplica contenção de layout, estilo e tamanho inline; o próprio contêiner não pode ser alterado pela consulta, só os descendentes. Navegador sem suporte: mantenha uma grade ou media query de reserva.
- Tailwind 4: `@container` no pai e `@md:` no filho (referência do `tailwind-docs`).

## Altura de tela: `vh`, `svh`, `lvh`, `dvh` (MDN length)

- `svh` e `lvh` são fixos e estáveis; `dvh` "não é estável" e MDN avisa que pode redimensionar o conteúdo durante a rolagem, com custo de desempenho.
- Regra prática: `min-h-dvh` em tela que centraliza um cartão (login, erro) está certo; evite `h-dvh` com conteúdo que o usuário rola, e prefira `min-h-svh` onde a altura não pode pular. Isto é inferência da frase de MDN, não regra literal.
- `min-h` e não `h`: o conteúdo pode crescer (idioma mais longo, zoom, espaçamento de texto).
- Viewport (web.dev): `<meta name="viewport" content="width=device-width, initial-scale=1">`; não use `maximum-scale`, `minimum-scale`, `user-scalable`.

## No SIL
- Cortes `40rem` e `48rem` do respiro em `globals.css`; cabeçalho público muda em `lg`, não em `md` (a 768 px estourava 48 px); busca do dashboard vira segunda linha abaixo de `lg` (`docs/FRONTEND_UI.md`).
- `min-h-dvh` nas telas de auth e erro; `min-h-screen` ainda em 9 arquivos (lista no SKILL.md).
- Sem container query e sem `clamp()`. Candidatos reais a container: cartões de plano e de oferta que aparecem na Landing e no dashboard.
- Sem `viewport` exportado em `app/layout.tsx`; o padrão do Next para o meta viewport não foi lido aqui.

## Não verificado
- Colunas, margens e gutters do M3 por classe de tela; breakpoints e grades do GOV.BR na própria página; gutters e margens do GOV.BR (duas versões divergem).
- Padrão do Next 16 para o meta viewport.
- Suporte de navegador de container query e de `dvh` (não consultei tabela de compatibilidade).
