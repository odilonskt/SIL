# RTL, zoom a 200 por cento, reflow a 320 px, movimento reduzido e modo escuro

Lido em 2026-11-30. O WebFetch devolve resumo de modelo, não HTML bruto.

Fontes lidas:
- https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values
- https://web.dev/learn/css/logical-properties
- https://www.w3.org/WAI/WCAG22/Understanding/reflow.html (1.4.10, AA)
- https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html (1.4.12, AA)
- https://web.dev/articles/responsive-web-design-basics (viewport e zoom)
- https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion
- https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-color-scheme
Critérios 1.4.3, 1.4.4, 1.4.10, 1.4.11, 2.3.3 e 2.5.8: texto em `a11y-docs/references/criterios-wcag.md`. Não repetido aqui.

## RTL com propriedades lógicas

- MDN: propriedades lógicas "definem equivalentes relativos à direção" das físicas; conteúdo traduzido para outro modo de escrita "é renderizado como pretendido". `block` e `inline` dependem do `writing-mode`. Valores: `block-start`, `block-end`, `inline-start`, `inline-end`, `start`, `end`.
- Em texto horizontal LTR, `inline-start` é a esquerda; em RTL (árabe, hebraico), a direita. `margin-inline-start: 2rem` vira `margin-left` em LTR e `margin-right` em RTL sem mudar a regra. (Tabela de mapeamento: conhecimento geral citado no resumo do MDN, não texto da página.)
- web.dev: com a língua da página em árabe o fluxo inline corre da direita para a esquerda; `margin-left` fixo deixa o ícone encostado no texto do lado errado.
- Mapa para Tailwind 4 (classes: `tailwind-docs/references/variantes-dark-responsivo-rtl.md`): `ml/mr` -> `ms/me`; `pl/pr` -> `ps/pe`; `left/right` -> `start/end`; `text-left/right` -> `text-start/end`; `border-l/r` -> `border-s/e`; `rounded-l/r` -> `rounded-s/e`. O mapa de `border-s/e` e `rounded-s/e` não foi lido na doc do Tailwind: Não verificado.
- O que não espelha sozinho: ícone direcional (seta, `ChevronRight`), `translate-x`, sombras laterais, animação com deslocamento horizontal (marquee). Inverta com `rtl:` ou com uma variável como o `--marquee-dir` do SIL.
- Números, URLs e trechos em outro idioma dentro do árabe seguem a bidi do navegador; teste com dados reais.
- Idioma e direção: `<html lang dir>` (SIL: `getLocaleDirection`). Atributo `lang` e critério 3.1.1: `a11y-docs`.

## Zoom a 200 por cento e reflow a 320 px

- 1.4.10 (AA): sem rolagem em duas dimensões a 320 CSS px de largura (conteúdo de rolagem vertical) e 256 px de altura (rolagem horizontal); 320 px equivale a janela de 1280 px a 400% de zoom. Exceções: o que exige layout bidimensional (mapas, diagramas, vídeo, jogos, apresentações, tabelas de dados; a célula ainda deve refluir). Texto de 200%: 1.4.4, em `a11y-docs`.
- Como obter: layout fluido (`%`, `fr`, `minmax`, `flex-wrap`, `grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr))`), imagens `max-width: 100%`, nada de largura fixa em px maior que 320 (web.dev: "Using percentages instead makes the columns narrower on smaller screens"). A forma `repeat(auto-fit, minmax(...))` é minha, não está na fonte.
- `min-w-0` em filho de flex/grid com texto longo (senão o filho não encolhe e a página estoura); `break-words` ou `overflow-wrap: anywhere` em URL e e-mail.
- Tabela larga: contêiner com `overflow-x-auto` (o SIL faz), sem rolar a página.
- Não bloqueie o zoom: sem `maximum-scale`, `minimum-scale` nem `user-scalable` (web.dev).
- Teste: janela de 320 px (e a 1280 px com zoom de 400%), zoom de texto, espaçamento 1.4.12. O `scripts/a11y-audit.js` mede só a rolagem horizontal por largura (`scrollWidth > innerWidth`); zoom e espaçamento de texto são à mão.

## Movimento reduzido (MDN)

- Valores: `no-preference` e `reduce`; `@media (prefers-reduced-motion)` equivale a `reduce`.
- MDN: animação "pode causar desconforto" em quem tem distúrbio vestibular; escalar ou deslocar objetos grandes é gatilho. O exemplo de MDN troca `scale` por um `opacity` suave em vez de apagar o efeito.
- Padrão: efeito decorativo e contínuo (marquee, glow pulsante, parallax, auto-play) some; transição curta de estado vira fade ou instantânea; rolagem suave desliga (`scroll-behavior: auto`).
- Critério 2.3.3 (AAA, fora do alvo): `a11y-docs`.
- Em Tailwind: `motion-reduce:` e `motion-safe:` (`tailwind-docs`).

## Modo escuro (MDN) e contraste

- `prefers-color-scheme: light | dark`; `light` vale também quando o usuário não escolheu. Padrão comum: claro por padrão e `dark` sobrescreve (MDN).
- `color-scheme` (propriedade) e `<meta name="color-scheme">` aparecem em "veja também" na página de MDN: o que a propriedade faz com controles nativos e barra de rolagem não foi lido aqui. Não afirme.
- Tema por classe (`.dark`, `next-themes`) não depende da media query; quem escolheu "sistema" é tratado pelo JS do `next-themes`.
- Contraste vale em cada tema: texto 4,5:1, componentes 3:1 (`a11y-docs`, 1.4.3 e 1.4.11). Verifique os pares do tema escuro tanto quanto os do claro, e o neon do `--primary` como texto (falha no claro, ver comentário em `globals.css`).
- Sombra some no escuro e a superfície mais clara marca a elevação: princípio geral do Material, não lido aqui.

## No SIL
- `<html lang dir>` por locale; `MobileNav` e `Sheet` abrem do lado final (`side` calculado no servidor); `Marquee` usa `--marquee-dir` (-1 em RTL); formulários usam `start-3`/`ps-10`/`end-1`/`pe-12`.
- Falta em árabe (confirmado no código): `mr-2` e `ml-2` em ícone de botão, `absolute right-4` no alternador de tema de `forgot-password-form`, `reset-password-form` e `verify-email`, `text-left` e `pr-3` nas tabelas de `bots-admin-page`, `sm:text-left` em `DialogHeader`, `border-r`/`border-l` e `left-0`/`right-0` em `ui/sheet.tsx` (variantes por lado). Nenhum `rtl:`/`ltr:` no código.
- Reduced motion: regra global em `globals.css` + `lib/motion.ts` (`useMotionPreferences`) + 13 arquivos com `motion-reduce:` ou media query. Cobre `BlurFade` e `Marquee` (`docs/FRONTEND_UI.md`).
- Tema: `next-themes` (classe), tokens `.dark` em `globals.css`; razões de contraste do tema claro estão em `docs/FRONTEND_UI.md`; as do escuro não.
- Sem `viewport` exportado, sem `maximumScale`/`userScalable` em `src/app`.

## Não verificado
- Efeito real do `color-scheme` sobre rolagem e controles nativos no tema escuro do SIL.
- Mapa `border-s/e` e `rounded-s/e` na doc do Tailwind.
- Contraste de cada par do tema escuro; comportamento do `next-themes` com `enableColorScheme`.
- Telas em árabe reais (nenhuma foi aberta nesta sessão).
