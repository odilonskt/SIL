## 1. Primitivos (executor: frontend)

- [ ] 1.1 Teste primeiro: `src/components/ui/skeleton.test.tsx` cobre `aria-hidden`, `SkeletonRegion` (`role="status"`, `aria-busy`, um texto único, `label` custom), `motion-reduce:animate-none`, tokens semânticos e ausência de texto/dado. Verificar com `cd packages/frontend && yarn -s jest src/components/ui/skeleton.test.tsx` (falha antes).
- [ ] 1.2 Estender `components/ui/skeleton.tsx` com os compostos e atualizar `components/ui/README.md`. Verificar com `yarn -s jest src/components/ui` e `yarn -s type-check`.

## 2. Esqueletos de página e loading.tsx (executor: frontend)

- [ ] 2.1 Teste primeiro: `src/components/skeletons/page-skeletons.test.tsx` (cada esqueleto: um `role="status"`, `aria-busy`, estrutura da tela, sem texto fictício) e `src/app/loading-routes.test.tsx` (cada `loading.tsx` renderiza o shell com o título e o esqueleto). Verificar com `yarn -s jest src/components/skeletons src/app/loading-routes.test.tsx` (falha antes).
- [ ] 2.2 Criar `components/skeletons/page-skeletons.tsx` e os `loading.tsx` das 11 rotas. Verificar com os mesmos testes (passam) e `ls src/app/*/loading.tsx src/app/settings/*/loading.tsx`.

## 3. Telas de cliente (executor: frontend)

- [ ] 3.1 Testes primeiro: auth pendente e API pendente/resolvida em products-list, affiliate-links-list, notifications-list, automations-page, reports-page, bots-admin-page, profile-form, activity-feed, billing-page, credentials-page, change-password-form. Verificar com `yarn -s jest src/components/products src/components/affiliate-links src/components/notifications src/components/automations src/components/reports src/components/bots src/components/profile src/components/settings` (falham antes).
- [ ] 3.2 Trocar os blocos `h-64`/`animate-pulse` à mão pelos esqueletos nas telas e em `require-role`. Verificar com os mesmos testes (passam) e `grep -rnE "animate-pulse|h-64 rounded" src/components src/app --include=*.tsx | grep -v test | grep -v ui/skeleton` (restam só usos justificados).

## 4. Verificação geral (executor: frontend)

- [ ] 4.1 Tipos, lint e suíte. Verificar com `yarn -s type-check`, `yarn -s eslint <arquivos alterados>` e `yarn -s jest`.
- [ ] 4.2 Não verificado aqui (declarar no PR): `yarn build`, navegador (360 px, claro/escuro) e medição de CLS (Lighthouse), cobertos pelo roteiro da #118.
