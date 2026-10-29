# Design

## Fatos que moldam o desenho (lidos no código)

- O menu das áreas autenticadas mora dentro de cada página, não em `layout.tsx`: `dashboard/page.tsx` usa
  `DashboardShell`; `products`, `affiliate-links`, `automations` e `reports` usam `Header` + `main.container mx-auto
  px-4 py-8`. Só `admin/layout.tsx` e `staff/layout.tsx` têm layout com shell. Consequência: um `error.tsx` em `app/`
  substitui a página inteira, menu incluso, então a tela de erro precisa oferecer saída (início e painel); e um
  `loading.tsx` só evita salto de layout se repetir essa mesma estrutura externa.
- `app/error.tsx` é renderizado dentro de `app/layout.tsx`, portanto dentro de `NextIntlClientProvider`: `useTranslations`
  funciona. `app/global-error.tsx` substitui o layout raiz, então não há provedor.
- O cookie `NEXT_LOCALE` não é `httpOnly` (o `language-switcher` o grava via `document.cookie`; o `proxy.ts` o grava sem
  `httpOnly`), então um Client Component consegue lê-lo.
- `components/ui/alert.tsx` usa `left-4` e `pl-7` (lados físicos): não serve para RTL com ícone. Usar markup próprio com
  `Button`, `Skeleton` e classes lógicas; `Alert` só se sem ícone.
- Regra do Next vinda do pedido, a conferir nos docs da versão instalada (a leitura de
  `node_modules/next/dist/docs/` foi negada a quem escreveu esta spec; o executor DEVE ler `error`, `global-error`,
  `not-found` e `loading` ali antes de codar, como manda `packages/frontend/AGENTS.md`): `error.tsx` e `global-error.tsx`
  são Client Components; `global-error.tsx` renderiza `<html>` e `<body>`.

## Decisões

### D1. Idioma e texto no `global-error` (decisão técnica, recomendada)

Alternativas: (a) importar os 7 JSONs inteiros: pesa o bundle de erro com a landing inteira em 7 idiomas; (b) arquivo
paralelo de strings de erro em TS: duplica chaves fora de `messages/` e foge da paridade da #150; (c) **importar
dinamicamente só `messages/<idioma>.json` após montar e traduzir com `createTranslator` do `next-intl`** (confirmar a
exportação na 4.14.5), com texto de reserva embutido em `pt`. Recomendado: (c). O texto de reserva é coberto por um
teste que o compara com `pt.json`, para não divergir.

### D2. Tema escuro no `global-error` (decisão técnica, recomendada)

`next-themes` não existe ali. Recomendado: efeito que lê `localStorage["theme"]` (chave padrão do `next-themes`) e,
se for `system` ou ausente, `prefers-color-scheme`, e põe a classe `dark` no `<html>`. Sem script inline (compatível
com `harden-frontend-headers-and-csp`). Se o `globals.css` não chegar ao `global-error` no build, importá-lo no próprio
arquivo (verificar no `yarn build`).

### D3. `loading.tsx` replica a estrutura da página

Dashboard: `DashboardShell` + esqueleto. Demais: `div.min-h-screen.bg-background` + `Header` + `main.container` +
esqueleto. Alturas fixas nos blocos (título, cartões, tabela) para não saltar. O `loading.tsx` só aparece durante
navegação/streaming de rota; o carregamento de dados feito no cliente dentro dos componentes continua com seus
próprios estados (#142, fora de escopo). Importar `Header` do caminho que existir (ver
`rename-misplaced-frontend-components`).

### D4. Escopo do `error.tsx`

Só `app/error.tsx` (raiz). `admin` e `staff` ficam sem `error.tsx` próprio nesta change. Erros em manipuladores de
evento e chamadas `axios` já tratadas pelas telas não chegam a uma fronteira de erro do React; continuam com o
tratamento de cada tela (#142).

### D5. Botão de tentar de novo chama `retry`, com `reset` de reserva (achado do QA, #244)

Alternativas: (a) só `reset`, como a spec dizia: `reset` apenas faz `setState({ error: null })` no boundary; num erro
vindo de Server Component reaproveita o mesmo resultado com erro e o usuário continua na tela de erro; (b) **`retry`**
(Next 16.3.5): `startTransition(() => { router.refresh(); reset(); })`, refaz a busca no servidor e limpa o erro, e é o
que a doc recomenda na maioria dos casos; (c) chamar `router.refresh()` e `reset()` no próprio componente: duplica o
que o Next já oferece. Decidido: (b). `error.tsx` chama `retry`; se a prop não vier, cai em `reset` (tipada como
opcional) para não quebrar em versão ou contexto sem `retry`. A regra de privacidade não muda: a tela nunca mostra
`error.message`, `error.digest` nem `error.stack`. `global-error` também recebe `retry` (mesmo `ErrorBoundary`, dentro
do `AppRouterContext`), então usa `retry ?? reset` igual ao `error.tsx`.

Fonte (verificada, tarefas 6.1 e 6.3): `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md`
linhas 117-121 (`retry`), 155-157 (`reset`), 169-205 (exemplo de `global-error` com `retry`) e 331-332 (`retry` estável
desde v16.3.0); `dist/client/components/error-boundary.js` linhas 39-47 e 110-115; `dist/client/components/app-router.js`
linhas 413-445. Não há `global-error.md`. Não verificado: o caminho de `global-error` no dev (HotReloader, `app-router.js`
linha 405), só o de produção; conferir no `yarn dev` (tarefa 5.3).

## Decisões do dono (com recomendação)

1. **Reportar o erro a um serviço externo?** Recomendação: **não**. Nada vai a terceiros sem consentimento (#228). Esta
   change não adiciona nenhum envio; `console.error` do erro no navegador é aceitável, sem enviá-lo a lugar nenhum. Se
   o dono quiser, é outra change, depois do banner de consentimento.
2. **Texto exato das mensagens.** Recomendação em `pt` (o executor propõe os outros 6; o dono revisa antes do merge):
   - `RouteError.title`: "Algo deu errado"
   - `RouteError.description`: "Não foi possível exibir esta tela. Tente novamente; se continuar, volte mais tarde."
   - `RouteError.retry`: "Tentar novamente"; `RouteError.home`: "Ir para o início"; `RouteError.dashboard`: "Ir para o painel"
   - `NotFound.title`: "Página não encontrada"; `NotFound.description`: "O endereço não existe ou foi movido."
   - `NotFound.home`: "Ir para o início"; `NotFound.dashboard`: "Ir para o painel"
   - `Loading.label`: "Carregando"
3. **Link do not-found para o painel de visitante deslogado.** Recomendação: mostrar sempre início e painel; o painel
   já redireciona ao login quando não há sessão (`shouldRedirectToLogin` em `lib/api.ts`). Mostrar o `error.digest`
   ao usuário: recomendação **não** nesta change.

## Riscos

- Nome da prop de tentar de novo: `retry` confirmado na doc instalada (16.3.5, estável desde 16.3.0), inclusive para
  `global-error`. A reserva em `reset` cobre só versão do Next sem `retry`.
- Tradução automática dos 6 idiomas sem revisão nativa: o dono revisa os textos curtos antes do merge.
- Ordem com `rename-misplaced-frontend-components`: quem entrar depois ajusta os imports do `Header`.

## Migração

Nenhuma. Só arquivos novos e chaves novas nos JSONs.
