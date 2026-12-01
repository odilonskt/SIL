# Dark mode, responsivo, variantes de estado e RTL

Fontes (todas mostram v4.3 no seletor de versão da doc):
- https://tailwindcss.com/docs/dark-mode
- https://tailwindcss.com/docs/responsive-design
- https://tailwindcss.com/docs/hover-focus-and-other-states
- https://tailwindcss.com/docs/margin (não há página dedicada a propriedades lógicas/RTL)

## Dark mode (dark-mode)
- Padrão: a variante `dark` usa a media feature `prefers-color-scheme`.
- Trocar para classe: `@custom-variant dark (&:where(.dark, .dark *));` e `<html class="dark">`.
- Trocar para atributo: `@custom-variant dark (&:where([data-theme=dark], [data-theme=dark] *));`
- Claro/escuro/sistema: o JS da doc usa `localStorage.theme` e `window.matchMedia("(prefers-color-scheme: dark)")` e faz `classList.toggle("dark", ...)`; o comentário diz para colocá-lo inline no `head` para evitar FOUC.
- A doc diz que o armazenamento é livre (até no servidor, renderizando a classe).
- Base = claro: `bg-white dark:bg-gray-900`.

## Responsivo (responsive-design)
- Meta viewport: `<meta name="viewport" content="width=device-width, initial-scale=1.0" />`
- Breakpoints (em rem): `sm` 40rem (640px), `md` 48rem (768px), `lg` 64rem (1024px), `xl` 80rem (1280px), `2xl` 96rem (1536px).
- Mobile-first: sem prefixo vale em todos os tamanhos; `sm:` vale "a partir de" sm, não "em telas pequenas".
- Faixa: `md:max-xl:flex`; só um breakpoint: `md:max-lg:flex`. `max-sm` = `@media (width < 40rem)`.
- Custom: `--breakpoint-xs: 30rem;` em `@theme` gera `xs:`; remover: `--breakpoint-2xl: initial;`. Usar a mesma unidade em todos para a ordenação sair certa.
- Arbitrário: `max-[600px]:bg-sky-300`, `min-[320px]:text-center`.
- Container query: `@container` no pai e `@md:flex-row` no filho; `@max-md:`, `@sm:@max-md:`; nomeado `@container/main` + `@sm/main:`; `@min-[475px]:`; tamanhos `--container-*`. `cqb`/`cqh` exigem `@container-size`.

## Estados (hover-focus-and-other-states)
- `hover:`, `focus:`, `active:`, `focus-visible:` (foco por teclado), `disabled:`, `checked:`, `invalid:`, `first:`, `last:`, `odd:`, `even:`.
- Na tabela de referência, `hover` é `@media (hover: hover) { &:hover }`.
- `group` + `group-hover:`; nomeado `group/item` + `group-hover/item:`; `in-focus:` responde a qualquer ancestral sem `group`.
- `peer` + `peer-invalid:`; nomeado `peer/draft` + `peer-checked/draft:`. "the `peer` marker can only be used on previous siblings".
- `has-checked:`, `group-has-[a]:`, `not-focus:`, `not-supports-[display:grid]:`.
- `aria-checked:`, `aria-[sort=ascending]:`, `data-active:`, `data-[size=large]:`; custom: `@custom-variant aria-asc (&[aria-sort="ascending"]);`
- `before:`/`after:` já põem `content: ''`; `placeholder:`, `file:`, `marker:`, `selection:`, `open:`, `inert:`.
- Mídia: `motion-reduce:`, `motion-safe:`, `forced-colors:`, `print:`, `portrait:`.
- `*:` filhos diretos, `**:` todos os descendentes; utilitário no próprio filho não sobrescreve (mesma especificidade, gerado depois).
- Empilhar: `dark:md:hover:bg-fuchsia-600`. Arbitrária: `[&_p]:mt-4`, `[&.is-dragging]:active:cursor-grabbing`.

## RTL e propriedades lógicas
- `rtl:` e `ltr:` (hover-focus-and-other-states): "conditionally add styles in right-to-left and left-to-right modes"; exemplo `ltr:ml-3 rtl:mr-3`.
- `ms-<n>` = `margin-inline-start`, `me-<n>` = `margin-inline-end` (página margin); o exemplo da doc usa `dir="ltr"` e `dir="rtl"`.
- `mbs-<n>`/`mbe-<n>` = `margin-block-start`/`margin-block-end`.

Não verificado: `ps-*`/`pe-*` e `text-start`/`text-end` (páginas padding e text-align não lidas); se `mbs-*`/`mbe-*`, `in-*` e `inert:` existem na v4.1 do projeto; se há nota de FOUC além do comentário no JS; o nome exato das classes de Next 16 para o `head` inline.
