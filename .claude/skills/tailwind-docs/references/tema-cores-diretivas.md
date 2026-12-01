# Tema (@theme), cores, funções e diretivas

Fontes (todas mostram v4.3 no seletor de versão da doc):
- https://tailwindcss.com/docs/theme
- https://tailwindcss.com/docs/colors
- https://tailwindcss.com/docs/functions-and-directives

## @theme (página theme)
- Variável de tema gera classe: `--color-mint-500: oklch(0.72 0.11 178);` habilita `bg-mint-500`, `text-mint-500`, `fill-mint-500`, e vira CSS var (`var(--color-mint-500)`).
- `@theme` para o que deve gerar utilitário; `:root` para variável comum. Variáveis de tema devem ser de nível superior, não dentro de seletor ou media query.
- Namespaces: `--color-*`, `--font-*`, `--text-*`, `--font-weight-*`, `--tracking-*`, `--leading-*`, `--breakpoint-*` (gera variante `sm:`), `--container-*` (variante `@sm:` e `max-w-md`), `--spacing-*`, `--radius-*`, `--shadow-*`, `--blur-*`, `--aspect-*`, `--ease-*`, `--animate-*`.
- Estender: `--font-script: Great Vibes, cursive;` habilita `font-script`.
- Sobrescrever: `--breakpoint-sm: 30rem;`. Trocar o namespace inteiro: `--color-*: initial;` e depois as suas. Zerar tudo: `--*: initial;`.
- Keyframes ficam dentro do `@theme`, ao lado de `--animate-*`.
- Referência a outra variável: `@theme inline { --font-sans: var(--font-inter); }`. Sem `inline`, o `var()` é resolvido onde foi definido, não onde é usado.
- Por padrão só variáveis usadas saem no CSS; `@theme static` gera todas.
- Compartilhar tema: arquivo CSS importado (`@import "../brand/theme.css";`).
- Em CSS próprio: `var(--text-base)`; em valor arbitrário: `rounded-[calc(var(--radius-xl)-1px)]`.
- A doc de theme não cobre `prefix(tw)`; ver migracao-v3-v4.md (upgrade guide).

## Cores (página colors)
- Paleta padrão: cores de 50 a 950 definidas em OKLCH (ex.: `--color-sky-500: oklch(68.5% 0.169 237.323);`); `black` e `white` em hex.
- Utilitários de cor: `bg-*`, `text-*`, `border-*`, `outline-*`, `ring-*`, `fill-*`, `stroke-*`, `accent-*`, `caret-*`, `decoration-*` e outros.
- Opacidade: `bg-sky-500/50`, `bg-pink-500/[71.37%]`, `bg-cyan-400/(--my-alpha-value)`.
- Uso em CSS: `color: var(--color-gray-950);`; `--alpha(var(--color-gray-950) / 10%)` ajusta opacidade.
- Customizar: `--color-midnight: #121063;` em `@theme`; desligar uma família: `--color-lime-*: initial;`.
- Cor que referencia variável própria (ex.: tema claro/escuro em `:root`): `@theme inline { --color-canvas: var(--acme-canvas-color); }`.
- Escuro: `bg-white dark:bg-gray-800` (a base é o claro).

## Diretivas e funções (página functions-and-directives)
- `@import "tailwindcss";` inclui o Tailwind.
- `@theme`: tokens (fontes, cores, breakpoints).
- `@source`: arquivos que a detecção automática não pega.
- `@utility`: utilitário próprio que aceita variantes (`hover`, `focus`, `lg`).
- `@variant`: aplica variante dentro de CSS (`@variant dark { background: black; }`).
- `@custom-variant`: define variante nova.
- `@apply`: injeta utilitários em CSS próprio.
- `@reference`: importa folha só para referência, sem emitir CSS (`@reference "tailwindcss";`).
- `@plugin` e `@config`: plugin e config JS legados, só por compatibilidade.
- `@layer`: a página NÃO o cobre (ver estilos-e-deteccao.md).
- `--alpha(var(--color-lime-300) / 50%)` compila para `color-mix(in oklab, ..., transparent)`.
- `--spacing(4)` compila para `calc(var(--spacing) * 4)`.
- `theme(spacing.12)`: "deprecated"; preferir variáveis CSS.

Não verificado: se a v4.1 do projeto já tinha `--spacing()` e `--alpha()`; se `taupe`, `mauve`, `mist`, `olive` (citadas na lista de cores da doc v4.3) existem na v4.1; a página de cores não fala de P3 nem de `color-mix`; a lista exata de namespaces é um resumo da tabela da página.
