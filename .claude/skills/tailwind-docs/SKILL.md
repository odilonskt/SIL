---
name: tailwind-docs
description: Resume a documentação oficial do Tailwind CSS v4 para estilizar telas. Usar ao mexer com classe do Tailwind, @theme, tema escuro, breakpoint, variante (hover, focus-visible, aria, data, group, peer), classe que não gera, RTL ou subida de v3 para v4.
---

# Tailwind CSS v4 (índice da doc oficial)

Base: tailwindcss.com/docs, páginas mostram v4.3. O projeto usa ^4.1: recurso muito novo pode não existir; confira no `package.json`.
Abra só a referência da tarefa.

| Tarefa | Referência |
|---|---|
| Subir v3 para v4, utilitário renomeado, instalar no Next/PostCSS, navegadores, Preflight | references/migracao-v3-v4.md |
| `@theme`, cores, `--alpha()`, `--spacing()`, diretivas | references/tema-cores-diretivas.md |
| `@utility`, `@layer`, `@variant`, `@custom-variant`, classe que não gera, `@source` | references/estilos-e-deteccao.md |
| Dark mode, breakpoint, container query, hover/focus/aria/data/has/group/peer, RTL | references/variantes-dark-responsivo-rtl.md |

## Armadilhas (fato da doc + fonte)

1. Classe montada por string (`` `bg-${color}-600` ``) não é gerada: o Tailwind lê texto puro e a classe completa nunca aparece. Use mapa com nomes completos. /docs/detecting-classes-in-source-files
2. Arquivos do `.gitignore`, `node_modules`, binários, CSS e lockfiles não são escaneados; inclua com `@source "../caminho"` ou `@source inline("...")`. /docs/detecting-classes-in-source-files
3. `dark:` usa `prefers-color-scheme` por padrão; para classe ou atributo, redefina com `@custom-variant dark (...)`. /docs/dark-mode
4. `hover:` só vale quando o dispositivo principal suporta hover (v4); no toque não dispara. /docs/upgrade-guide
5. v4: variantes empilhadas aplicam da esquerda para a direita (`*:first:pt-0`) e `!` vai no fim (`flex!`). /docs/upgrade-guide
6. Renomeados no v4: `shadow-sm` vira `shadow-xs`, `rounded` vira `rounded-sm`, `outline-none` vira `outline-hidden`, `ring` vira `ring-3`; borda padrão é `currentColor`. /docs/upgrade-guide
7. Variável de tema só em `@theme` de nível superior gera classe; ao referenciar outra variável use `@theme inline`, senão o `var()` resolve onde foi definido. /docs/theme
8. `peer` só afeta irmãos seguintes (o marcador fica em irmão anterior); `*:` não é sobrescrito por utilitário no próprio filho. /docs/hover-focus-and-other-states
9. RTL: `ms-*`/`me-*` mapeiam `margin-inline-start/end` e seguem `dir`; `ltr:`/`rtl:` existem para o resto. /docs/margin e /docs/hover-focus-and-other-states
10. `@apply` em CSS module ou `<style>` de Vue/Svelte precisa de `@reference "../app.css";`; classe própria vai em `@utility` (substitui `@layer utilities`). /docs/compatibility e /docs/upgrade-guide

## No SIL (conferido em `packages/frontend`, 2026-11-30)
- Instalado: tailwindcss 4.3.5, igual à doc (a dúvida 4.1 x 4.3 não vale).
- Dark mode por classe: `@custom-variant dark (&:is(.dark *))` em `globals.css`; plugins `daisyui` e `tailwindcss-animate`; tema em `@theme inline` e `@theme static`.
- `tailwind.config.ts` existe, mas `globals.css` não tem `@config`: no v4 o arquivo não é lido (o `content` e o `theme.extend` dele não valem). `components.json` ainda o cita. Classe nova vai em `@theme`/`@utility`, não nesse arquivo.

Suporte: Safari 16.4+, Chrome 111+, Firefox 128+ (/docs/compatibility).
Não verificado: diferenças entre a 4.1 do projeto e a 4.3 da doc; páginas padding e text-align (`ps-*`, `text-start`).
