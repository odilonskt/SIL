## Why

A auditoria do QA da Fase 2 de acessibilidade do frontend achou lacunas WCAG 2.2 AA que leitor de tela e teclado sentem:

- Erros de campo em `forgot-password-form.tsx`, `change-password-form.tsx` e `reset-password-form.tsx` são um `<p>` solto sem `aria-invalid`, `aria-describedby` nem `role="alert"` (#253; 3.3.1, 3.3.3, 4.1.3). Confirmado no código: o `reset-password-form.tsx` tem o mesmo defeito. `login-form` e `register-form` já usam `components/ui/form.tsx` e estão corretos.
- Resultados que mudam sem navegação (listas filtradas, carregamento, confirmações, toasts) não são anunciados; `aria-live`/`role="status"` só existem em `ui/alert.tsx` e `app/status/page.tsx` (#254; 4.1.3).
- `axe-core` 4.14.0 está instalado, mas nenhum teste Jest o roda (#256); a única auditoria é `scripts/a11y-audit.js`, manual via playwright-cli.
- O skip link tem texto fixo em pt em `auth-shell.tsx` e `dashboard-shell.tsx`, embora `Nav.skipToContent` já exista nos 7 `messages/*.json` (a tarefa 3.2 de `refine-frontend-layout-a11y` está feita) e `site-header.tsx` já o use via next-intl (2.4.1 em outros idiomas). O `NextIntlClientProvider` já envolve o app em `src/app/layout.tsx`.
- `src/app/apple-icon.png` ainda mostra o tucano (#252) e `react-query` v3, sem imports, convive com `@tanstack/react-query` v5 (#255).

## What Changes

- Migrar `forgot-password-form`, `reset-password-form` e `change-password-form` para o padrão `Form`/`FormField`/`FormItem`/`FormLabel`/`FormControl`/`FormMessage` de `ui/form.tsx` (docs/FRONTEND_UI.md, seção Formulários), com foco no primeiro campo inválido.
- Criar um componente único `LiveRegion` (`components/ui/live-region.tsx`) para anúncios `role="status"`/`aria-live="polite"` e aplicá-lo em: contagem de resultados e carregamento das listas de products, affiliate-links, users (admin), notifications e reports; confirmação de salvar nos formulários de configurações. Erros continuam em `Alert` (`role="alert"`).
- Skip link: `auth-shell` e `dashboard-shell` passam a usar `useTranslations("Nav")` com `skipToContent` (nenhuma chave nova para ele). Textos novos de erro/status vão para os 7 `messages/*.json` com teste de paridade do namespace novo.
- Helpers de teste `src/test-utils/intl.tsx` e `src/test-utils/axe.tsx` (a pasta `src/test-utils` não existe aqui nem na main) e um teste axe por tela: login, register, forgot-password, reset-password, change-password, dashboard shell e landing.
- Gerar `src/app/apple-icon.png` (180x180) a partir de `public/logos/sil/sil-avatar-v2.svg`.
- Última tarefa, separada: remover `react-query` v3 (pedir ao usuário `! yarn --cwd packages/frontend remove react-query`, pois `yarn.lock` é bloqueado).
- Fora de escopo: #247 (já aberto), #226/#244 (fronteiras de erro), #245 (ESLint), animações (Fase 3), dinâmica de dados (Fase 4) e traduzir os demais textos fixos em pt dessas telas além dos novos. `scripts/a11y-audit.js` não é duplicado (continua como auditoria de contraste/layout no navegador). Complementa `refine-frontend-layout-a11y`, sem alterá-lo.

## Capabilities

### New Capabilities
- `frontend-a11y-forms-live-regions`: erros de formulário associados e anunciados, regiões live padronizadas, skip link traduzido, verificação axe automatizada, marca SIL no apple-icon e remoção da dependência duplicada.

### Modified Capabilities
Nenhuma.

## Impact

- `packages/frontend/src/components/auth/{forgot-password-form,reset-password-form,auth-shell}.tsx`, `components/settings/change-password-form.tsx`, `components/layout/dashboard-shell.tsx`, listas de products, affiliate-links, admin/users, notifications e reports.
- Novos: `components/ui/live-region.tsx`, `src/test-utils/{axe,intl}.tsx`, testes axe por tela; `src/app/apple-icon.png` substituído.
- `packages/frontend/messages/*.json` (7 idiomas) e `src/i18n/messages.test.ts`.
- `packages/frontend/package.json` e `yarn.lock` (remoção de `react-query`, feita pelo usuário). Sem migração, sem env.
