# Escala tipográfica, peso, medida de linha e hierarquia

Lido em 2026-11-30. O WebFetch devolve resumo de modelo, não HTML bruto.

Fontes lidas:
- https://web.dev/learn/design/typography
- https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html (1.4.8, AAA)
- https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html (1.4.12, AA)
- https://developer.mozilla.org/en-US/docs/Web/CSS/clamp
- https://developer.mozilla.org/en-US/docs/Web/CSS/length
- https://web.dev/articles/responsive-web-design-basics
Só por resumo de busca (página não carregou): https://m3.material.io/styles/typography/applying-type (escala M3).

## Medida de linha

- web.dev: a linha de 66 caracteres (letras e espaços) é tida como ideal (Bringhurst); faixa aceitável de 45 a 75 em coluna única. Fixe com `max-inline-size` em `ch`, por exemplo `66ch`.
- web.dev (responsive basics): teoria clássica de 70 a 80 caracteres; adicione breakpoint quando o bloco passa de cerca de 10 palavras por linha.
- WCAG 1.4.8 (AAA, fora do alvo A/AA do SIL): largura de até 80 caracteres, ou 40 para CJK; o usuário precisa poder ajustar, o autor não precisa fixar.
- Inferência (não está na fonte): `ch` é a largura do glifo `0` (MDN length), e um ideograma ocupa cerca de 1em, mais que o `0`. Então `max-w-prose` (65ch) dá bem menos ideogramas por linha em zh, ja e ko do que letras em pt. Confira no navegador antes de ajustar.
- Texto corrido leva a medida; título, card e linha de tabela não precisam dela.

## Hierarquia: tamanho, peso e entrelinha

- web.dev: tenha uma escala tipográfica no design system para priorizar a hierarquia; "line-height" unitless (exemplo 1,5); linhas curtas aceitam `line-height` maior.
- web.dev não dá regra de peso para hierarquia (só fala de fonte variável). Regra de peso do SIL vem do repo: 400 corpo, 500 rótulo, 600 título (`minimal-ui-source.test.ts`).
- Escala do Material 3 (resumo de busca; confirme na página antes de citar): display 57/64, 45/52, 36/44; headline 32/40, 28/36, 24/32; title 22/28, 16/24, 14/20; body 16/24, 14/20, 12/16; label 14/20, 12/16, 11/16 (sp e entrelinha); títulos e display ~1,2 de entrelinha, corpo ~1,5. Title e label em peso Medium. Para web, use como proporção, não como valor.
- Regras práticas minhas, não de fonte oficial: um `h1` por tela; poucos degraus de tamanho por seção, com a diferença vinda de tamanho e peso juntos; `text-muted-foreground` para o secundário (contraste: `a11y-docs`).
- GOV.BR tipografia (fonte, escala, entrelinha): Não verificado.

## `clamp()` e texto fluido (MDN)

- `clamp(min, val, max)` = `max(min, min(val, max))`.
- Para texto, o máximo deve ser relativo e pelo menos o dobro do mínimo, para o texto chegar a 200% no zoom (WCAG 1.4.4). Exemplo de MDN: `font-size: clamp(1rem, 2.5vw, 2rem);`.
- Inferência (MDN não diz isto): o valor preferido só em `vw` não acompanha o zoom de texto; some `rem` a ele (`clamp(1rem, 0.9rem + 1vw, 2rem)`).
- Espaço fluido segue a mesma lógica; o SIL resolve espaço por degrau de media query, não por `clamp()`.

## Espaçamento de texto (1.4.12, AA)

- O layout precisa sobreviver, sem perda de conteúdo ou função, a: entrelinha 1,5, parágrafo 2, letra 0,12, palavra 0,16 vezes a fonte. Não obriga a aplicar esses valores.
- Consequência: nada de `h-*` fixo em volta de texto, `line-clamp` que esconde informação necessária, nem `overflow-hidden` em botão com rótulo (com 7 idiomas o rótulo muda de comprimento; o SIL não mediu isso).

## No SIL
- `globals.css`: `body` 1rem e `line-height: 1.6`; `h1`, `h2`, `h3` com `line-height: 1.2` e `text-wrap: balance`; `font-sans` = pilha do sistema com `--font-inter`.
- Herói `h1`: `text-4xl sm:text-5xl font-semibold tracking-tight`; `/precos` `h1`: `text-3xl font-semibold`; título do cartão de login `text-2xl`. Subtítulos `text-lg text-muted-foreground max-w-prose`.
- `max-w-prose` em 10 ou mais pontos; `max-w-2xl` a `max-w-6xl` como largura de seção.
- Teto de 6 tamanhos de `text-*` e pesos 400/500/600 na Landing (`minimal-ui-source.test.ts`).
- Falta: `clamp()`, escala nomeada de tipo (só utilitários `text-*`), e conferência da medida em zh, ja e ko.
- `tokens.json` (DM Sans, Verdana serif, h1 32 px) está defasado: não use como escala.

## Não verificado
- Página do M3 de tipografia e página do GOV.BR (tipografia): não carregaram.
- Medida em CJK com a fonte real do SIL.
- Expansão de rótulo nos 7 idiomas (pt, en, es, zh, ja, ko, ar): sem medição.
