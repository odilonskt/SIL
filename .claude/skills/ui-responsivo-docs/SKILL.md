---
name: ui-responsivo-docs
description: Reúne fatos de MDN, web.dev, GOV.BR Design System e Material Design 3 sobre layout responsivo, breakpoints, container queries, unidades (rem, ch, dvh, clamp), espaçamento, escala tipográfica, medida de linha, zoom 200 por cento, reflow a 320 px, modo escuro, movimento reduzido e RTL com propriedades lógicas. Usar ao criar ou ajustar o layout de uma tela, escolher breakpoint, espaçamento ou tamanho de texto, corrigir estouro lateral, tela alta no celular, árabe (RTL) ou animação. Regras de WCAG (contraste, alvo, foco) ficam em a11y-docs.
---

# ui-responsivo-docs (layout, espaço e hierarquia; só fonte oficial)

Leia só a referência da tarefa. Cada arquivo traz URL, data de leitura (2026-11-30) e "Não verificado".
Critérios WCAG (contraste 1.4.3, foco, alvo 2.5.8, 1.4.4, 1.4.10, 2.3.3): o texto está em `a11y-docs/references/criterios-wcag.md`; aqui só se aponta.
Classes do Tailwind (variantes, `rtl:`, `ms-*`): `tailwind-docs/references/variantes-dark-responsivo-rtl.md`.

| Tarefa | Referência |
|---|---|
| Breakpoints, grade, container query, `dvh`, `min-h`, estouro lateral | references/layout-e-breakpoints.md |
| Escala de espaço (4 ou 8), proximidade, gutter, respiro de cartão e seção | references/espacamento-e-escala.md |
| Escala tipográfica, peso, medida de linha, `line-height`, `clamp()`, 7 idiomas | references/tipografia-e-hierarquia.md |
| RTL (árabe), zoom 200 por cento, reflow 320 px, movimento reduzido, modo escuro | references/rtl-zoom-e-movimento.md |

## 10 armadilhas

1. Breakpoint por aparelho envelhece; escolha onde o conteúdo quebra e comece pelo menor. `https://web.dev/learn/design/media-queries` e `https://web.dev/articles/responsive-web-design-basics`
2. Medida absoluta (`px`) não acompanha a fonte que o usuário escolheu; use `rem` para texto. `https://developer.mozilla.org/en-US/docs/Web/CSS/length`
3. `dvh` muda enquanto a barra do navegador some e pode redimensionar o conteúdo durante a rolagem; `svh` é estável. `https://developer.mozilla.org/en-US/docs/Web/CSS/length`
4. `clamp()` em texto: o máximo precisa ser relativo e pelo menos o dobro do mínimo, senão o zoom a 200% não chega. `https://developer.mozilla.org/en-US/docs/Web/CSS/clamp`
5. `maximum-scale`, `minimum-scale` e `user-scalable` impedem o zoom do usuário; não use. `https://web.dev/articles/responsive-web-design-basics`
6. Medida de linha: 45 a 75 caracteres (ideal ~66) com `max-inline-size` em `ch`; WCAG 1.4.8 (AAA) pede no máximo 80, ou 40 para CJK. `https://web.dev/learn/design/typography` e `https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html`
7. Altura fixa em texto quebra quando o usuário aplica espaçamento de texto (linha 1,5, parágrafo 2, letra 0,12, palavra 0,16 vezes a fonte): 1.4.12 AA. `https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html`
8. `margin-left`/`padding-right`/`left`/`text-align: left` ficam do lado errado em RTL; use as lógicas (`margin-inline-start`). `https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values` e `https://web.dev/learn/css/logical-properties`
9. `container-type: inline-size` contém o tamanho inline: um contêiner sem largura própria pode colapsar; a consulta vale para o ancestral, não para o próprio elemento. `https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries`
10. `prefers-reduced-motion: reduce` pede menos movimento (escala e deslocamento de objeto grande são o gatilho), não "sem feedback"; troque por fade. `https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion`

## No SIL (conferido em `packages/frontend/src` e `docs/FRONTEND_UI.md`, 2026-11-30)

Já faz:
- Três tokens em `app/globals.css`, `@theme static`: `--spacing-gutter` 1rem (1,5rem a partir de 40rem), `--spacing-card` 1,25rem (1,5rem), `--spacing-section` 4rem (6rem a partir de 48rem). Utilitários `px-gutter`, `p-card`, `py-section`. Os cortes `40rem` e `48rem` coincidem com `sm` e `md` do Tailwind.
- Prefixos responsivos usados (contagem aproximada em `app` e `components`, com testes): `sm:` 177, `lg:` 45, `md:` 34, `xl:` 4; nenhum `2xl:`. Nenhum `@container`, nenhum `clamp()`.
- Alvo de toque: `Button` e `Input`/`Select` sobem para 44 px com `pointer-coarse:h-11` (default 40, `sm` 36, `icon` 40 px em mouse); o fechar do `Dialog` usa `pointer-coarse:p-3`. Regra e critério: `docs/FRONTEND_UI.md` e `a11y-docs`.
- `min-h-dvh` em `auth-shell`, `login-form`, `register-form`, `error`, `global-error-screen` e `page-skeletons`; `Dialog` com `max-h-[90dvh]`; `Sidebar` com `svh`.
- Corpo 1rem com `line-height: 1.6`; `h1` a `h3` com `line-height: 1.2` e `text-wrap: balance`. Texto corrido com `max-w-prose` em 10 ou mais pontos da Landing e de `/precos`. Landing limitada a 6 tamanhos de `text-*` e pesos 400/500/600 por `app/minimal-ui-source.test.ts`.
- `<html lang dir>` vem de `getLocaleDirection` (árabe = RTL); cerca de 88 usos de classes lógicas (`ps`, `pe`, `ms`, `me`, `start`, `end`, `text-start`, `text-end`). `MobileNav` abre pelo lado final do texto.
- Tema: `next-themes` por classe `.dark`, `defaultTheme="system"`, tokens em `:root` e `.dark`. Sem `userScalable` nem `maximumScale` em lugar nenhum de `src/app`.
- Movimento: `@media (prefers-reduced-motion: reduce)` em `globals.css` zera animação e transição de todo o CSS (`0.01ms !important`), liga `scroll-behavior: auto` e desliga marquee, `page-in`, `glow-primary`; `lib/motion.ts` cobre o que é JS.
- Tabelas largas rolam no próprio contêiner (`overflow-x-auto` em 7 arquivos); `scripts/a11y-audit.js` mede rolagem horizontal em 320, 390, 768, 1024 e 1440.

Falta (confirmado no código):
- 9 arquivos ainda usam `min-h-screen` (100vh): `blog/page`, `blog/[slug]/page`, `help/page`, `not-found`, `status/layout`, `legal-document-layout`, `forgot-password-form`, `reset-password-form`, `verify-email`. Os três de senha e e-mail também usam `p-4` no lugar de `px-gutter`.
- Cerca de 109 usos de classe física em 39 arquivos, e nenhum `rtl:`/`ltr:`: `mr-2` em ícone de botão (`avatar-dropdown`, `affiliate-links-list`, `automations-page`, `connections-section`, `templates-section`), `absolute right-4` no alternador de tema das três telas acima, `text-left`/`pr-3` nas tabelas de `bots-admin-page`, `sm:text-left` em `DialogHeader`, `ml-2`/`ml-1` em ícones. Em árabe o ícone fica do lado errado.
- `offer-stack.tsx` tem altura fixa (`h-[560px] sm:h-[590px]`, `h-[518px] sm:h-[548px]`): risco com espaçamento de texto e zoom (armadilha 7).
- Sem `clamp()`/tipografia fluida, sem container query (cartões reaproveitados dependem só do viewport) e sem `color-scheme` declarado em CSS.
- Zoom a 200 por cento e RTL não são medidos pelo roteiro; só a rolagem horizontal por largura e o RTL por cookie, à mão (`docs/FRONTEND_UI.md`).
- `src/design-system/tokens.json` e `tokens.ts` estão defasados em relação a `globals.css` (DM Sans e serif Verdana, fundo `#f2eaea`, escala de 4 px com `xs` a `2xl`) e só `example-button.tsx` os importa. A fonte da verdade é `globals.css`.

## Não verificado
- Páginas de `m3.material.io` e `gov.br/ds` são aplicações JavaScript: o WebFetch devolveu só o título. Breakpoints e colunas do GOV.BR e a escala tipográfica do M3 vêm de resumo de busca, não da leitura da página; margens, gutters e colunas do M3 por classe de tela, e a escala de espaço e a tipografia do GOV.BR, não foram confirmadas. Ver cada referência.
- O WebFetch devolve resumo de modelo, não HTML bruto; MDN, web.dev e W3C foram lidos assim.
- Contraste medido no tema escuro (`docs/FRONTEND_UI.md` só traz razões do claro) e o comportamento real em Safari iOS (barra de endereço, `dvh`) não foram testados.
