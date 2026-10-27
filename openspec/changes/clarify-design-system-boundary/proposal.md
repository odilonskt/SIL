# Proposal

## Why

O frontend tem quatro lugares que parecem "o design system", e só um deles alimenta a interface (levantamento com
`grep` dos imports em `packages/frontend/src`):

| Lugar | O que tem | Quem usa |
|---|---|---|
| `src/app/globals.css` | tokens semânticos em `oklch` (`--primary`, `--background`, `--border`, `--ring`, `--radius` e outros) em `:root` e `.dark`, mapeados para utilitários Tailwind por `@theme inline` | todo o app (`bg-primary`, `text-muted-foreground`...) |
| `src/design-system/` | `tokens.json` (326 linhas, paleta com `primary` verde-limão `#aaff1b`), `tokens.ts` (222, helpers `getColor`, `getSpacing`...), `USAGE.md` (220) e `example-button.tsx` (197, com `ExampleButton`, `ExampleButtonTailwind`, `ExampleCard`) | **ninguém**: nenhum arquivo de `src/` importa `@/design-system` nem `example-button`; só o `USAGE.md` e arquivos de `docs/archive/` o citam |
| `src/components/ui/` | 26 primitivos no estilo shadcn (`components.json`: estilo `new-york`, `baseColor: neutral`, `cssVariables: true`) mais `README.md` com as convenções (loading com `Skeleton`, foco, movimento, contraste) | 20 dos 26 são importados fora de `ui/`; `aspect-ratio`, `button-group`, `command` e `chart` não têm nenhum importador, e `separator` e `tooltip` só são usados dentro de `ui/` (`sidebar.tsx`, `button-group.tsx`) |
| `src/components/magicui/` | 5 componentes animados (`animated-beam`, `animated-theme-toggler`, `blur-fade`, `magic-card`, `marquee`) | Landing, dashboard e perfil; `animated-theme-toggler` não tem importador (o alternador real é `home/theme-toggle-button.tsx`) |

O `design-system/` descreve outra marca (verde-limão sobre fundo `#f2eaea`) que **contradiz** os tokens reais
(`--primary: oklch(0.205 0 0)`, neutro). Quem lê `USAGE.md` aprende a pintar com `getColor('primary', 'light')` e
`style={{ ... }}` em vez de classes Tailwind, que é o oposto da regra do `packages/frontend/CLAUDE.md` ("use os tokens
semânticos de `globals.css`"). É o que um agente ou pessoa nova copia primeiro.

Ainda há um segundo sistema de estilo carregado sem uso real: `@plugin "daisyui"` em `globals.css` (dependência
`daisyui`), cujas classes (`btn`, `navbar`, `dropdown`) só aparecem em código morto removido por
`rename-misplaced-frontend-components` (`Avata/page.tsx`, `AuthActions.tsx`, `app/HeardPage.tsx`).

## What Changes

Uma fronteira única, escrita onde quem edita o frontend lê (`packages/frontend/CLAUDE.md`):

- **Tokens**: a única fonte é `src/app/globals.css` (variáveis CSS + `@theme`). Não existe cópia em TS ou JSON.
- **`components/ui/`**: primitivos genéricos, sem conhecimento de domínio; seguem `ui/README.md`. Não importam de
  nenhuma outra pasta de componentes.
- **`components/magicui/`**: componentes decorativos e animados de apresentação, sem lógica de negócio, também sem
  importar componentes de domínio.
- **`components/<domínio>/`** (`affiliate-links`, `automations`, `products`, ...): componentes de tela que compõem
  `ui/` e `magicui/` e falam com `lib/api.ts`.
- Removidos por serem só exemplo, sem uso: a pasta `src/design-system/` inteira (`tokens.json`, `tokens.ts`,
  `USAGE.md`, `example-button.tsx`) e `components/magicui/animated-theme-toggler.tsx`.
- Fora de escopo: reescrever `ui/` (a `redesign-site-shadcn-style` e a `refine-frontend-layout-a11y` mexem nos
  primitivos e em `globals.css`), migrar `bg-gray-300` de `ui/avatar.tsx` (única cor literal numerada encontrada),
  trocar a marca/logo, e decidir a paleta futura (ver perguntas abertas em `design.md`).

Perguntas abertas para o dono (detalhadas em `design.md`): (1) o verde-limão do `tokens.json` é a marca pretendida? Se
sim, ele migra para `globals.css` em vez de ser descartado; (2) apagar os primitivos shadcn sem uso (`aspect-ratio`,
`button-group`, `command`, `chart`)? (3) remover o plugin `daisyui` nesta change?

Pré-requisito de ambiente: o dono tem alterações locais não commitadas em `app/globals.css` (tokens de respiro e
contraste de `--ring` e `--muted-foreground`), em `components/ui/*` e em `packages/frontend/package.json`. Esta change só
toca `globals.css` e `package.json` se a pergunta 3 for "sim". O executor parte de uma branch limpa e espera conflitos
de merge nesses dois arquivos, registrando-os no PR. As apagadas (`design-system/`, `animated-theme-toggler.tsx`) não
têm alteração local.

Base da branch: não é `main`. Local e remoto, `main` está 37 commits atrás de `chore/organize-monorepo`; a branch
limpa deve sair de `origin/chore/organize-monorepo` (commit `0202405`). As specs desta change estão em arquivos ainda
não commitados da árvore do dono; ele precisa commitá-las na branch base antes de o executor começar.

Ordem: executar depois de `rename-misplaced-frontend-components` (que remove os usos do daisyUI) e alinhar com
`redesign-site-shadcn-style` (tarefas 2.1 e 2.7, que alteram `globals.css` e documentam a escala visual em
`docs/FRONTEND_UI.md`).

## Capabilities

### New Capabilities
- `frontend-design-system-boundary`: o que mora em cada pasta de componentes do frontend, qual é a fonte dos tokens
  de design e o que não pode existir (tokens paralelos, componentes de exemplo sem uso).

### Modified Capabilities
(nenhuma)

## Impact

- Removidos: `packages/frontend/src/design-system/` (4 arquivos) e
  `packages/frontend/src/components/magicui/animated-theme-toggler.tsx`.
- Editado: `packages/frontend/CLAUDE.md` (seção Layout), e, se a pergunta 3 for "sim", `app/globals.css`,
  `packages/frontend/package.json` e `yarn.lock`.
- `docs/archive/` fica como está (registro histórico).
- Sem mudança de aparência, rota, API ou banco; a pergunta 3 exige comparação visual nos dois temas.
