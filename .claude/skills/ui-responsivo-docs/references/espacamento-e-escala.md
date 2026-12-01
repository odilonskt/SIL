# Escala de espaçamento, proximidade e respiro

Lido em 2026-11-30. O WebFetch devolve resumo de modelo, não HTML bruto.

Fontes lidas:
- https://developer.android.com/design/ui/mobile/guides/layout-and-content/grids-and-units (Google, base do Material)
- https://developer.mozilla.org/en-US/docs/Web/CSS/length (rem e preferência do usuário)
Fontes só por resumo de busca (a página não carregou no WebFetch):
- https://www.gov.br/ds/fundamentos-visuais/grid e https://next-ds.estaleiro.serpro.gov.br/fundamentos/espacamento (GOV.BR)
- https://m3.material.io/foundations/layout/applying-layout (Material 3)
Do repositório: `docs/FRONTEND_UI.md`, `packages/frontend/src/app/globals.css`.

## Base 4 ou 8 (fato)

- Android/Material: "Android UI utilizes an 8 dp grid for layout, components, and spacing"; elementos menores (ícones, tipo, partes de componente) alinham a uma grade de 4 dp. Resumo: "If using a baseline grid, stick to measurements of 4 and 8." (lida)
- GOV.BR: o resumo de busca cita espaçamentos e dimensões em múltiplos de 8, e que breakpoints extras devem ser múltiplos de 8. Não lido na página.
- Conclusão: as duas fontes pedem 8 como passo de layout e 4 como passo fino. A escala do Tailwind (cada passo = 0,25rem, 4 px) cobre as duas: use 2, 4, 6, 8 (8, 16, 24, 32 px) entre blocos, como o SIL já exige, e 1, 2, 3 (4, 8, 12 px) dentro de componente.
- Escala de espaço nomeada do M3 e tokens de espaço do GOV.BR: Não verificado.

## Proximidade: entre grupos mais que dentro do grupo

- Regra de design (Gestalt): itens relacionados ficam mais perto entre si do que de outros grupos. Não achei página oficial dos três sistemas que a enuncie com número; é princípio geral, não fato citado.
- Regra que o SIL já escreveu (`docs/FRONTEND_UI.md`): o espaço entre blocos irmãos é maior ou igual ao espaço interno dos blocos; título com mais espaço acima do que abaixo; sem espaçamento avulso (`py-[72px]`).
- Aplicação: rótulo e campo `gap-1.5` a `gap-2`; campo a campo `gap-4`; grupo a grupo `gap-6` a `gap-8`; seção a seção `py-section`.
- Teste rápido: se você não distingue onde um grupo termina, o espaço entre grupos é igual ao interno; aumente o externo, não reduza o interno.

## Unidade do espaço

- Prefira `rem` (os tokens do SIL já são rem): MDN length diz que medida absoluta não acompanha a preferência de fonte do usuário e recomenda relativa para `font-size`. O respiro em rem cresce junto com a fonte; isso ajuda no zoom de texto.
- Densidade: `pointer-coarse` aumenta alvo sem mudar o desktop (`Button`, `Input`, `Select`). Critério de alvo (WCAG 2.5.8): `a11y-docs/references/criterios-wcag.md`.

## No SIL
- `@theme static` com `--spacing-gutter` (1 e 1,5rem), `--spacing-card` (1,25 e 1,5rem), `--spacing-section` (4 e 6rem); os degraus estão em `:root` dentro de `@media (min-width: 40rem)` e `(min-width: 48rem)` (sem "inline", para a media query poder sobrescrever).
- `px-gutter` nunca fica abaixo de 16 px, nem a 320 px.
- Landing: sem `border-t`/`border-b` entre seções; o espaço é `py-section`.
- Desvios: `forgot-password-form`, `reset-password-form` e `verify-email` usam `p-4` (16 px fixos) no lugar de `px-gutter`. `tokens.json` ainda lista escala `xs` 4 a `2xl` 48 px sem uso real (defasado).
- O `docs/FRONTEND_UI.md` fala em "passos 2, 4, 6 e 8" só para o espaço entre blocos irmãos; ele não define a escala dentro de componente (a sugestão de 1 a 3 acima é minha, não regra do repo).

## Não verificado
- Escala de espaço e tokens do GOV.BR; margens, gutters e escala de espaço do M3 (páginas dinâmicas não carregaram).
- Que `docs/FRONTEND_UI.md` e o código concordem em todo o dashboard: li `globals.css`, a Landing, `/precos` e o login, e fiz grep nas demais telas.
