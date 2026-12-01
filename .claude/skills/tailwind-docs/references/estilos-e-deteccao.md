# CSS próprio (@utility, @layer, @variant) e detecção de classes (@source)

Fontes (ambas mostram v4.3 no seletor de versão da doc):
- https://tailwindcss.com/docs/adding-custom-styles
- https://tailwindcss.com/docs/detecting-classes-in-source-files

## Como o Tailwind acha classes (detecting-classes-in-source-files)
- Trata os arquivos como texto puro, sem parsear código; procura tokens que podem ser classe e descarta os que não existem.
- Por isso não entende concatenação nem interpolação.
- Errado: `text-{{ error ? 'red' : 'green' }}-600` e `` `bg-${color}-600` ``; as classes completas nunca aparecem no texto.
- Certo: classes completas, ou um mapa com nomes completos:
```jsx
const colorVariants = {
  blue: "bg-blue-600 hover:bg-blue-500",
  red: "bg-red-600 hover:bg-red-500",
};
```
- Não são escaneados: arquivos do `.gitignore`, `node_modules`, binários, arquivos CSS, lockfiles.
- Incluir caminho: `@source "../node_modules/@acmecorp/ui-lib";` (relativo à folha de estilo).
- Ignorar caminho: `@source not "../src/components/legacy";`
- Safelist: `@source inline("underline");` e com variantes/intervalos: `@source inline("{hover:,focus:,}underline");`, `@source inline("{hover:,}bg-red-{50,{100..900..100},950}");`
- Excluir: `@source not inline("...")`.
- Base do scan = diretório de trabalho; mudar: `@import "tailwindcss" source("../src");` (útil em monorepo).
- Desligar a detecção automática: `@import "tailwindcss" source(none);` e listar `@source` à mão.

## Estilos próprios (adding-custom-styles)
- Valor arbitrário: `top-[117px]`, `bg-[#bada55]`, `fill-(--my-brand-color)` (atalho de `fill-[var(--my-brand-color)]`).
- Propriedade arbitrária: `[mask-type:luminance]`, `[--scroll-offset:56px]`; variante arbitrária: `lg:[&:nth-child(-n+3)]:hover:underline`.
- Espaço: `_` vira espaço (`grid-cols-[1fr_500px_2fr]`); `\_` mantém o underscore; em JSX usar `String.raw`.
- Ambiguidade: `text-(length:--my-var)` (tamanho) e `text-(color:--my-var)` (cor).
- `@layer base { h1 { font-size: var(--text-2xl); } }` para estilo base.
- `@layer components { .card { padding: --spacing(6); } }` para classes de componente; utilitários ainda sobrescrevem (`<div class="card rounded-none">`).
- `@variant` em CSS próprio: `@variant dark { background: black; }`; empilha (`@variant hover:focus`) ou lista (`@variant hover, focus`).

## @utility
- Simples: `@utility content-auto { content-visibility: auto; }` (funciona com `hover:content-auto`).
- Complexo, com aninhamento: `@utility scrollbar-hidden { &::-webkit-scrollbar { display: none; } }`
- Funcional: `@utility tab-* { tab-size: --value(--tab-size-*); }`
- `--value()` aceita chave de tema, tipos nus (`integer`, `number`, `ratio`, `percentage`), literais (`"inherit"`), valor arbitrário (`[integer]`) e `--default(4)`.
- Modificador: `line-height: --modifier(integer, --default(1));`
- Negativo é utilitário separado: `@utility -inset-* { inset: calc(--value([percentage], [length]) * -1); }`

## @custom-variant
- `@custom-variant theme-midnight (&:where([data-theme="midnight"] *));`
- Forma com bloco usa `@slot`; vários níveis aceitam `@media (...) { &:hover { @slot; } }`.

Não verificado: se `--value()`, `--modifier()` e `@source inline()` existem na v4.1 do projeto; a doc de detecção não cita Next.js nem Turbopack; ordem exata de precedência entre `@layer components` e `@utility` além do que o upgrade guide diz.
