# Proposal

## Why

Uma auditoria somente leitura das telas do app logado achou cinco classes de defeito, todas de comportamento (não de
visual) e todas sentidas pelo usuário comum:

1. **Texto do servidor na tela, sem filtro.** `packages/frontend/src/lib/errors.ts` (linhas 8-16) devolve
   `response.data.message` de qualquer resposta de erro. 42 arquivos mencionam `getApiErrorMessage` (38 componentes, mais
   `hooks/useAnalytics.ts`, `app/status/page.tsx` e o próprio teste). Uma resposta 500 do Nest ou de um proxy com mensagem
   interna aparece para o usuário como veio.
2. **Falha de API que vira "vazio" ou carregamento eterno**, o que faz o usuário concluir que não tem dados:
   `notifications/notifications-list.tsx` engole o erro de `GET /notifications` (31-35) e mostra "Nenhuma notificação ainda."
   (117), e "Marcar todas como lidas" não tem `catch` (55-63); `dashboard/stats-cards.tsx` deixa os seis esqueletos para
   sempre (32-40); `profile/activity-feed.tsx` (a auditoria citou o nome como `components/dashboard/activity-feed.tsx`,
   mas o arquivo vive em `profile/`) troca o erro por `setItems([])` e diz "Sua atividade vai aparecer aqui..." (65);
   `settings/credentials-page.tsx` ignora a falha e mostra o cartão de tags como se estivesse vazio (30-33).
3. **Ação destrutiva em um clique.** `users/users-list.tsx` (154-179) troca o papel de qualquer usuário, inclusive para
   `ADMIN`, ao escolher no `Select`, e desativa a conta no botão "Desativar", sem pedir confirmação.
4. **Controles sem nome acessível.** `dashboard/marketplace-carousel.tsx` (166-196) tem 4 botões só com ícone (anterior e
   próximo, desktop e móvel) e N indicadores `<button>` sem nome; `bots/bots-admin-page.tsx` tem dois `Select` de filtro
   sem `aria-label` (232 e 248) e mostra `log.errorMessage` sem limite (193); `feedback/star-rating-input.tsx` (17-30)
   usa `role="radio"` em `<button>` sem foco visível e sem setas, então a nota por teclado é ruim e quase invisível.
5. **Beco sem saída "Você precisa estar logado".** Doze telas mostram só esse texto, sem link para `/login`, e nem
   distinguem "sem sessão" de "não deu para verificar a sessão" (o `AuthProvider` põe `user = null` em qualquer erro de
   `/auth/me`, inclusive rede e 5xx).

Quem sente: o usuário (decisões erradas por falso "vazio", conta de colega desativada com um clique, quem usa leitor de
tela ou só teclado) e o dono (vazamento de texto interno, risco de erro humano na administração).

## What Changes

- **Mensagens de erro**: `getApiErrorMessage(error, fallback)` passa a devolver o texto do servidor **só** quando o status
  é 400, 403, 409, 422 ou 429, sendo a primeira mensagem se vier array, não vazia e com até 200 caracteres. Em 5xx, rede,
  timeout, 401, 404 e qualquer outro caso devolve o `fallback` do chamador. Novo helper `getApiErrorStatus(error)` para os
  dois chamadores que precisam do status (login e troca de senha, ver abaixo). Decisão do dono sobre quais status entram
  na lista (tomada): `design.md`, D1.
- **Falha não é vazio**: um único componente pequeno compartilhado, `LoadError` (`ui/alert` + `ui/button`, com
  `role="alert"` e botão "Tentar novamente"), usado em `notifications-list`, `stats-cards`, `activity-feed` e
  `credentials-page`. `markAllAsRead` ganha `catch` com mensagem. Antes de criar o componente, a tarefa 1.2 confere o que
  já existe em `components/ui` e `components/layout`.
- **Confirmação antes de agir**: trocar papel (qualquer papel, com texto reforçado para `ADMIN`) e desativar conta em
  `users-list.tsx` passam por um diálogo de confirmação acessível, construído com o `ui/dialog` existente
  (`ConfirmDialog` pequeno, reaproveitável). Ativar conta não pede confirmação. A autorização continua só no servidor:
  isto é confirmação de interface, não controle de acesso.
- **Nomes acessíveis**: botões e indicadores do carrossel, os dois filtros de `bots-admin-page`, `log.errorMessage`
  limitado a 200 caracteres, e `StarRatingInput` com rádios nativos (foco visível e setas pelo próprio navegador, sem
  dependência nova).
- **Sessão**: componente `SessionRequired` (em `components/auth/`) com link para `/login` nos 12 lugares do grep da
  tarefa 7.1; o `AuthProvider` ganha `sessionCheckFailed` para mostrar "Não foi possível verificar sua sessão" com
  "Tentar novamente" quando `/auth/me` falhou por rede ou 5xx.
- **Dois efeitos colaterais da regra de status, corrigidos aqui**: a tela de login não pode dizer "Credenciais inválidas"
  em um 500 e a troca de senha precisa continuar dizendo "Senha atual incorreta" no 401 (o backend usa
  `UnauthorizedException('Senha atual incorreta')`).
- **Textos novos em português fixo**, como o app logado é hoje (recomendação e motivo em `design.md`, D6; a migração é
  da #151).
- **Fora de escopo** (detalhe e achados separados em `design.md`): o visual do Landing e do Dashboard (redesign), a camada
  de dados com react-query, `loading.tsx` e `error.tsx` de rota (#142, #226/#244), i18n do app logado (#151) e os achados
  que merecem issue própria (cobrança por URL, limites de plano no front, `window.confirm`, `proxy.ts`, rotas
  duplicadas e o e-mail de contato).

## Capabilities

### New Capabilities
- `frontend-user-facing-errors`: que texto de erro a interface pode mostrar, como uma falha de API se apresenta (nunca
  como "vazio" ou carregamento eterno) e o que a pessoa vê quando não há sessão.
- `frontend-admin-action-confirmation`: ações administrativas de efeito grande (trocar papel, desativar conta) exigem
  confirmação acessível antes da chamada à API.
- `frontend-control-accessible-names`: controles listados têm nome acessível, e a nota por estrelas funciona por teclado
  com foco visível.

### Modified Capabilities
(nenhuma: `openspec/specs/` só tem `frontend-accessible-motion`, `marketplace-provider-registry`, `owned-resource-writes`
e `sales-post-lifecycle`, que não tratam disso)

## Impact

- `packages/frontend/src/lib/errors.ts` e `errors.test.ts` (regra de status, `getApiErrorStatus`).
- Novos: `components/ui/load-error.tsx`, `components/ui/confirm-dialog.tsx`, `components/auth/session-required.tsx`, cada
  um com teste colocado ao lado. (Se a tarefa 1.2 achar um componente equivalente criado pela tarefa 2.5 do redesign, o
  `LoadError` não é criado.)
- Editados: `notifications/notifications-list.tsx`, `dashboard/stats-cards.tsx`, `profile/activity-feed.tsx`,
  `settings/credentials-page.tsx`, `users/users-list.tsx`, `dashboard/marketplace-carousel.tsx`,
  `bots/bots-admin-page.tsx`, `feedback/star-rating-input.tsx`, `auth/auth-provider.tsx`, `auth/login-form.tsx`,
  `settings/change-password-form.tsx`, `auth/require-role.tsx` e as 11 telas restantes do grep de "Você precisa estar
  logado" (lista na tarefa 7.1). Nenhum desses arquivos é um dos que `rename-misplaced-frontend-components` move ou
  remove, nem um dos cinco de `split-large-frontend-components`.
- Sem backend, banco, variável de ambiente, dependência nova nem `messages/`. Nenhum pacote novo é necessário
  (`yarn.lock` é bloqueado; `@radix-ui/react-dialog` e `@radix-ui/react-select` já estão em `package.json`). Se o
  executor concluir que algo exige pacote novo (por exemplo `@radix-ui/react-radio-group`), a tarefa para e o dono instala.
- Sobreposições: `harden-frontend-headers-and-csp` (mesma função `getApiErrorMessage`), `redesign-site-shadcn-style`
  (tarefa 2.5 e fase 5), #142, #151, #226 e #244. Ordem e limites em `design.md`.
