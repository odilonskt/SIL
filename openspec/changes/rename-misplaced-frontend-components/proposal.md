# Proposal

## Why

Em `packages/frontend/src/components/` há componentes que não seguem o padrão do resto da pasta (um diretório por
domínio, arquivos em kebab-case):

- `Header/page.tsx` exporta `Header`, a barra superior das áreas autenticadas (navegação, busca, notificações, tema e
  `AvatarDropdown`). Chama-se `page.tsx`, nome reservado de rota do Next.js, mas vive fora de `src/app/`. É importado
  por 12 páginas (`affiliate-links`, `automations`, `bots`, `feedback`, `notifications`, `products`, `profile`,
  `reports`, `settings`, `settings/billing`, `settings/credentials`, `users`). Quem procura "a página X" no editor
  esbarra num falso `page.tsx`.
- `Avata/page.tsx` (erro de digitação de `Avatar`) exporta um `Avatar` com classes do daisyUI, textos fixos em inglês
  ("Profile", "Settings", "Logout" sem destino) e a imagem `/avatar-default.png`, que não existe em `public/`. Só é
  importado por `components/AuthActions.tsx`, e **nada importa `AuthActions`**: os dois são código morto. O menu de
  avatar de verdade é `components/auth/avatar-dropdown.tsx`.
- `src/app/HeardPage.tsx` (provável erro de digitação de `Header`) é do mesmo lote: um `export default` que não é
  rota (o arquivo não se chama `page.tsx`), com o mesmo `AuthSlot` em daisyUI, e também não é importado por ninguém.

Correção de um pressuposto do pedido: `Avata` não precisa de renome para `Avatar`, e sim de remoção, porque já existe
um componente real para o mesmo papel e ninguém usa este.

## What Changes

- `components/Header/page.tsx` passa a `components/layout/app-header.tsx` (a pasta `layout/` já tem `app-sidebar`,
  `dashboard-shell`, `section-sidebar`), com o export renomeado de `Header` para `AppHeader` (par de `AppSidebar` e sem
  confusão com `home/site-header.tsx`, o cabeçalho público). O comportamento não muda.
- Os 12 imports de `@/components/Header/page` passam a `@/components/layout/app-header`.
- Antes de mover, um teste de caracterização do cabeçalho fixa o comportamento atual; ele acompanha o arquivo.
- Removidos por código morto: `components/Avata/page.tsx`, `components/AuthActions.tsx` e `src/app/HeardPage.tsx`.
- A raiz de `components/` passa a conter só diretórios.
- Fora de escopo: corrigir o que a auditoria de `refine-frontend-layout-a11y` já registrou do cabeçalho (estouro
  horizontal a 1440 px), trocar o ícone da marca (é a tarefa 3.3 de `redesign-site-shadcn-style`), internacionalizar
  os textos do cabeçalho, e remover o plugin `daisyui` (ver `clarify-design-system-boundary`).

Pré-requisito de ambiente: o dono do repo tem alterações locais não commitadas em `components/layout/*`,
`components/home/*`, `components/auth/*`, `components/ui/*`, `app/globals.css` e `app/page.tsx`. O executor trabalha numa
branch limpa e deve esperar conflitos de merge, principalmente em `components/layout/`, e registrar na descrição do PR
os arquivos conflitantes e como foram resolvidos. `Header/page.tsx` em si não tem alteração local, e `AppSidebar` e
`DashboardShell` não importam o cabeçalho.

Base da branch: não é `main`. Local e remoto, `main` está 37 commits atrás de `chore/organize-monorepo` e não tem
`openspec/`, `docs/` nem `.claude/`. A branch limpa deve sair de `origin/chore/organize-monorepo` (commit `0202405`),
por exemplo com `git worktree add ../frontend-rename -b chore/rename-frontend-components origin/chore/organize-monorepo`.
As specs desta change estão em arquivos ainda não commitados da árvore do dono; ele precisa commitá-las na branch base
(ou o executor as lê de lá) antes de começar.

Ordem com outras changes abertas: `redesign-site-shadcn-style` (tarefa 3.3) cita `Header/page` ao trocar o
`JellyfishIcon`. Se ela rodar depois desta, usar o caminho novo; se rodou antes, o conflito é só de caminho.

## Capabilities

### New Capabilities
- `frontend-component-layout`: onde cada componente do frontend pode morar e como se chama (nomes reservados do
  Next.js só em `src/app`, raiz de `components/` só com diretórios, sem código morto de cabeçalho/avatar).

### Modified Capabilities
(nenhuma)

## Impact

- Arquivos: `packages/frontend/src/components/Header/page.tsx` (movido), `components/Avata/page.tsx`,
  `components/AuthActions.tsx` e `src/app/HeardPage.tsx` (removidos), 12 páginas em `src/app/**/page.tsx` (só a
  linha de import e o nome do componente), novo `components/layout/app-header.test.tsx`.
- Sem mudança de rota, API, banco ou variável de ambiente. Sem **BREAKING** para o usuário.
