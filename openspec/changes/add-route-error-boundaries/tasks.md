# Tasks

Executor: `frontend` (todas as tarefas). Rodar comandos pelo PowerShell, a partir de `packages/frontend`. Testes antes do
código que cobrem. Antes de começar, ler em `node_modules/next/dist/docs/` as páginas de `error`, `global-error`,
`not-found` e `loading` da versão instalada (16.3.5) e conferir o nome da prop de tentar de novo (o grupo 6 corrige
o botão para `retry`, #244).

## 1. Chaves de tradução (frontend)

- [x] 1.1 Escrever `src/i18n/boundaries-messages.test.ts`: para cada um dos 7 idiomas, `RouteError`, `NotFound` e `Loading` têm as mesmas chaves de `pt.json` e nenhum valor vazio. Verificar com `yarn test boundaries-messages` (falha antes das chaves).
- [x] 1.2 Adicionar `RouteError` (`title`, `description`, `retry`, `home`, `dashboard`), `NotFound` (`title`, `description`, `home`, `dashboard`) e `Loading` (`label`) aos 7 `messages/*.json`, textos de `design.md` em `pt` e traduções para os demais; não tocar nos namespaces existentes. Verificar com `yarn test boundaries-messages`.

## 2. Erro de rota e "não encontrado" (frontend)

- [x] 2.1 Escrever `app/error.test.tsx`: não exibe `error.message`, título por idioma, `reset` chamado uma vez ao acionar o botão (clique e teclado), um único `role="alert"`, `h1`, ordem de Tab. Verificar com `yarn test app/error` (falha antes do código).
- [x] 2.2 Escrever `app/not-found.test.tsx`: título traduzido e links `/` e `/dashboard`. Verificar com `yarn test not-found`.
- [x] 2.3 Criar `app/error.tsx` (Client Component, `useTranslations("RouteError")`, `Button` de `ui/`, tokens semânticos, classes lógicas). Verificar com `yarn test app/error`.
- [x] 2.4 Criar `app/not-found.tsx` com `NotFound`. Verificar com `yarn test not-found`.

## 3. Erro global (frontend)

- [x] 3.1 Escrever `app/global-error.test.tsx`: cookie `ar` gera `lang="ar"` e `dir="rtl"`; sem cookie e `navigator.language` `fr-FR` usa `pt`; falha do import mantém o texto de reserva e o `reset`; texto de reserva igual a `RouteError` de `pt.json`; `prefers-color-scheme: dark` põe `dark` no `<html>`; sem `error.message` no DOM. Verificar com `yarn test global-error` (falha antes do código).
- [x] 3.2 Criar `app/global-error.tsx` (`<html>` e `<body>` próprios, D1 e D2 do `design.md`, sem script nem estilo inline; importar `./globals.css` só se o build mostrar que não chega). Verificar com `yarn test global-error` e `yarn build`.

## 4. Esqueletos de carregamento (frontend)

- [x] 4.1 Escrever um teste por rota (`dashboard`, `products`, `affiliate-links`, `automations`, `reports`) ao lado de cada `loading.tsx`: `aria-busy="true"`, rótulo `sr-only` traduzido, ao menos um `Skeleton`, e a estrutura externa igual à da página (`Header` + `main.container mx-auto px-4 py-8`; `DashboardShell` no dashboard). Verificar com `yarn test loading` (falha antes do código).
- [x] 4.2 Criar os 5 `loading.tsx` com `ui/skeleton`, alturas fixas e o `Header` do caminho que existir na árvore (`@/components/Header/page` ou `@/components/layout/app-header`). Verificar com `yarn test loading`.

## 5. Fechamento (frontend)

- [x] 5.1 Verificar ausência de cor literal e de lado físico nos arquivos novos com `Grep` do padrão do cenário "Sem cor literal nem lado físico". Verificar: zero correspondências.
- [ ] 5.2 Rodar `yarn type-check`, `yarn test` e `yarn lint` em `packages/frontend`. Verificar: os três passam.
- [ ] 5.3 Conferir manualmente em `yarn dev` (idiomas `pt` e `ar`, tema claro e escuro): rota inexistente mostra o not-found; forçar um `throw` temporário numa página mostra o erro e o botão recarrega; remover o `throw`. Verificar: sem `throw` esquecido (`git diff`).

## 6. Tentar de novo com `retry` (frontend, achado do QA #244)

- [x] 6.1 Ler em `packages/frontend/node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md` e em `node_modules/next/dist/client/components/error-boundary.js` a assinatura de `retry` e `reset` (`retry` = `startTransition(() => { router.refresh(); reset(); })`; `reset` = `setState({ error: null })`). Se divergir do que o `design.md` D5 diz, parar e ajustar spec e design antes de codar. Verificar: anotar na própria tarefa o trecho lido. (Verificado: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md` linhas 117-121 (`retry` "tenta buscar de novo e renderizar de novo os filhos do boundary") e 155-157 (`reset` só limpa o estado, usar `retry()` na maioria dos casos), tabela de versões nas linhas 331-332 (`retry` estável desde v16.3.0); `dist/client/components/error-boundary.js` linhas 39-47: `reset` = `setState({ error: null })`, `retry` = `startTransition(() => { this.context?.refresh(); this.reset(); })`. Sem divergência com o design D5.)
- [x] 6.2 Atualizar `app/error.test.tsx` para os cenários novos (`retry` chamado uma vez e `reset` não; só `reset` fornecido: `reset` chamado uma vez; `digest` e `message` fora do DOM) e depois trocar `reset` por `retry` em `app/error.tsx` (prop `retry` e `reset` opcionais, botão chama `retry ?? reset`). Verificar com `yarn test app/error` (falha antes da troca).
- [x] 6.3 Conferir na doc `global-error.md` (mesma pasta) se `global-error` recebe `retry` e o que ele faz sem roteador montado. Se receber e funcionar: atualizar `app/global-error.test.tsx` e `app/global-error.tsx` como em 6.2 (cenário "Botão de tentar de novo no erro global"). Se não receber: manter `reset`, ajustar o cenário para só `reset` e registrar a conclusão no `design.md` D5. Verificar com `yarn test global-error`. (Verificado: não existe `global-error.md`; em `error.md` o exemplo de `global-error` (linhas 169-205) é `GlobalError({ error, retry })` com `onClick={() => retry()}`. Em `dist/client/components/app-router.js` linhas 413-445 o `global-error` é o `errorComponent` de um `RootErrorBoundary` (`errors/root-error-boundary.js`, que usa a mesma classe `ErrorBoundary`) dentro do `AppRouterContext.Provider`, então `this.context?.refresh()` existe e `retry` funciona. `global-error.tsx` usa `retry ?? reset`.)
- [x] 6.4 Rodar `yarn type-check` e `yarn test` em `packages/frontend` e conferir com `Grep` que `error.tsx` e `global-error.tsx` não renderizam `error.message`, `error.digest` nem `error.stack`. Verificar: type-check e testes passam e zero correspondências de renderização.

## Workflow follow-up

Depois de implementar: `qa` valida os cenários do spec (abre issues `[qa]` para defeitos); `devops` analisa só se o build
(`next build`) ou o CI quebrar; revisão (`reviewer`) e, aprovado, arquivar com `openspec archive add-route-error-boundaries`
(só o fluxo principal arquiva).
