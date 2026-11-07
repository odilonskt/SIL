## Why

A issue #142 (v1.1, "fluidez") aponta telas em branco ou com blocos genéricos enquanto o conteúdo carrega. Lendo o código em `packages/frontend`:

- Só existe `src/app/loading.tsx` (genérico, um título e três linhas); nenhuma rota autenticada tem `loading.tsx` próprio. Como o `DashboardShell` é renderizado dentro de cada `page.tsx`, a navegação entre telas mostra o esqueleto genérico no lugar do shell inteiro.
- Quase toda tela autenticada devolve, enquanto `useAuth()` carrega, um bloco único `h-64` (`products-list`, `affiliate-links-list`, `automations-page`, `reports-page`, `bots-admin-page`, `notifications-list`, `profile-form`, `billing-page`, `credentials-page`, `change-password-form`, `require-role`) que não lembra o cabeçalho, os cards nem a lista da tela: quando o conteúdo chega, a página salta (CLS).
- Há esqueletos de carregamento de dados também ad hoc: `div` com `animate-pulse` à mão (`notifications-list`, `activity-feed`, `billing-page`), `h-24`/`h-20` genéricos nas listas de produtos, links, campanhas e bots.
- O primitivo `Skeleton` não é decorativo para leitores de tela (sem `aria-hidden`) e não há um contêiner que anuncie "Carregando" uma única vez.

## What Changes

- Estender `components/ui/skeleton.tsx`: `Skeleton` passa a ser `aria-hidden`; novos compostos `SkeletonRegion` (`role="status"`, `aria-busy`, texto `sr-only` único), `SkeletonText`, `SkeletonPageHeader`, `SkeletonStat`/`SkeletonStatGrid`, `SkeletonCard`, `SkeletonList` e `SkeletonTable`, todos com os mesmos paddings e alturas de linha dos componentes reais e só tokens semânticos.
- Criar `components/skeletons/page-skeletons.tsx` com um esqueleto por tela que espelha o layout real (cabeçalho, grades, cards, listas, tabelas) e é usado tanto no `loading.tsx` da rota quanto na ramificação `isAuthLoading` da própria tela.
- Adicionar `loading.tsx` (dentro do `DashboardShell`, para o shell não piscar) em `dashboard`, `products`, `affiliate-links`, `automations`, `reports`, `notifications`, `profile`, `settings` (com `billing` e `credentials`) e `bots`.
- Trocar os blocos genéricos e os `animate-pulse` à mão pelos compostos nas telas listadas acima; onde já existe `LiveRegion` o esqueleto da lista é só decorativo (`aria-busy` no contêiner), sem segundo anúncio.
- Testes Jest/RTL dos primitivos e das telas trocadas (esqueleto aparece com a API pendente e some quando resolve).
- Fora de escopo (#142): camada de dados com react-query, `error.tsx`/`not-found.tsx`, atualização otimista, prefetch, `aria-live` de erro. Páginas públicas (home, precos, blog, docs, help, privacy, terms) são renderizadas no servidor a partir de conteúdo estático e não esperam dados no cliente, então não ganham esqueleto; `status` já tem esqueleto próprio e fica como está. Telas `admin/*`, `staff/*`, `users`, `feedback`, `coupons`, `settings/billing` interno por blocos e `PendingFeature` ficam para uma segunda passada.
- Não há medição de CLS nem teste no navegador nesta change: o espelhamento é por estrutura e classes iguais às reais, e a conferência visual (360 px, claro/escuro) é do roteiro da #118.

## Capabilities

### New Capabilities
- `frontend-page-skeletons`: estados de carregamento que espelham o layout de cada tela, acessíveis (um anúncio único, decoração oculta, movimento reduzido) e sem dado fictício.

### Modified Capabilities
Nenhuma.

## Impact

- `packages/frontend/src/components/ui/skeleton.tsx` (e `README.md` da pasta), novo `components/skeletons/page-skeletons.tsx`.
- Novos `src/app/{dashboard,products,affiliate-links,automations,reports,notifications,profile,settings,settings/billing,settings/credentials,bots}/loading.tsx`.
- Telas: `products-list`, `affiliate-links-list`, `automations-page`, `reports-page`, `bots-admin-page`, `notifications-list`, `profile-form`, `activity-feed`, `billing-page`, `credentials-page`, `change-password-form`, `require-role`.
- Sem mudança de API, backend, dependências ou env.
