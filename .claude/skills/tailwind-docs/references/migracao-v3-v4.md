# Migração v3 para v4, instalação, navegadores, Preflight

Fontes (todas mostram v4.3 no seletor de versão da doc):
- https://tailwindcss.com/docs/upgrade-guide
- https://tailwindcss.com/docs/installation/framework-guides/nextjs
- https://tailwindcss.com/docs/compatibility
- https://tailwindcss.com/docs/preflight

## Instalação com Next.js (página de instalação)
- `npm install tailwindcss @tailwindcss/postcss postcss`
- `postcss.config.mjs` com o plugin `"@tailwindcss/postcss": {}`
- Em `./app/globals.css`: `@import "tailwindcss";`
- Upgrade guide: o plugin PostCSS vive em `@tailwindcss/postcss` (no v3 era `tailwindcss`); `postcss-import` e `autoprefixer` podem ser removidos.
- Ferramenta de migração: `npx @tailwindcss/upgrade` (exige Node.js 20+).

## Navegadores (compatibility e upgrade guide)
- "Tailwind CSS v4.0 is designed for Safari 16.4+, Chrome 111+, and Firefox 128+."
- Upgrade guide: para navegador mais antigo, ficar no v3.4.
- Recursos de ponta (`field-sizing: content`, `@starting-style`, `text-wrap: balance`): se o alvo não suporta, não usar.
- v4.0 não foi feito para Sass, Less ou Stylus.
- CSS modules e `<style>` de Vue/Svelte/Astro: precisam de `@reference "../app.css";` para `@apply` enxergar tema e variantes; a doc recomenda evitar e usar classes no markup.

## Diretivas e sintaxe (upgrade guide)
- `@tailwind base/components/utilities` vira `@import "tailwindcss";`.
- Utilitário customizado: `@layer utilities { .tab-4 {...} }` vira `@utility tab-4 { tab-size: 4; }`.
- `!` vai no fim: `flex! bg-red-500! hover:bg-red-600/50!` (o antigo ainda funciona, obsoleto).
- Variável em valor arbitrário: `bg-[--brand-color]` vira `bg-(--brand-color)`.
- `grid-cols-[max-content,auto]` vira `grid-cols-[max-content_auto]` (underscore = espaço).
- Prefixo: `@import "tailwindcss" prefix(tw);` e usar `tw:flex tw:hover:bg-red-600`.
- Config JS não é mais detectada sozinha: `@config "../../tailwind.config.js";`.
- `corePlugins`, `safelist` e `separator` não existem no v4.0; safelist = `@source inline()`.
- `theme()` é obsoleto: usar `var(--color-red-500)`; em media query `theme(--breakpoint-xl)`.
- `container`: opções `center` e `padding` não existem; usar `@utility container { margin-inline: auto; padding-inline: 2rem; }`.
- Ordem de variantes empilhadas: v3 da direita para a esquerda, v4 da esquerda para a direita (`*:first:pt-0`).
- `hover` só vale quando o dispositivo principal suporta hover. Restaurar: `@custom-variant hover (&:hover);`.
- `space-y-*` e `divide-*` mudaram de seletor (`:not(:last-child)`, usa `margin-bottom`).
- `transform-none` não zera `rotate`, `scale`, `translate`; usar `focus:scale-none`.

## Utilitários removidos (upgrade guide)
`bg-opacity-*`, `text-opacity-*`, `border-opacity-*`, `divide-opacity-*`, `ring-opacity-*`, `placeholder-opacity-*` viram `bg-black/50` etc.
`flex-shrink-*` vira `shrink-*`; `flex-grow-*` vira `grow-*`; `overflow-ellipsis` vira `text-ellipsis`; `decoration-slice/clone` vira `box-decoration-slice/clone`.

## Renomeados (v3 para v4)
`shadow-sm`->`shadow-xs`, `shadow`->`shadow-sm`, idem `drop-shadow`, `blur`, `backdrop-blur`, `rounded-sm`->`rounded-xs`, `rounded`->`rounded-sm`, `outline-none`->`outline-hidden`, `ring`->`ring-3`.
- `outline` agora tem 1px por padrão; `outline-none` agora é `outline-style: none` de verdade.
- `ring` pad. de 3px para 1px, cor de `blue-500` para `currentColor`.
- Cor de `border-*`/`divide-*` pad.: de `gray-200` para `currentColor`.
- Placeholder: texto atual a 50% de opacidade. Botões: `cursor: default`, não `pointer`.
- `display` (`block`, `flex`) não vence mais o atributo `hidden`.

## Preflight (página preflight)
- Base sobre modern-normalize, na camada `base`. Margens e padding zerados; `h1`-`h6` com `font-size`/`font-weight: inherit`; `ol, ul, menu` sem marcador; `img, svg, video...` são `display: block`; `img, video` com `max-width: 100%`.
- Estender em `@layer base { h1 { font-size: var(--text-2xl); } }`.
- Desligar: não importar `tailwindcss/preflight.css` (importar só `theme.css` e `utilities.css` com `layer()`).

Não verificado: o que a v4.1 (versão do projeto) tinha de diferente de v4.3; a doc de instalação não cita a versão no texto; o guia diz "v4.0" nas frases de navegador e de `corePlugins`.
