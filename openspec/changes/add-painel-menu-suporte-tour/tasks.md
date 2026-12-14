## 1. Menu e Suporte (executor: frontend, PR #999)

- [x] 1.1 Menu em grupos (`navGroups`) e item de ADMIN filtrado por papel. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=app-sidebar`.
- [x] 1.2 Página `/support` com atalhos e `HelpForm`, com `loading.tsx`. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=support/page`.

## 2. Tour de boas-vindas (executor: frontend, PR #1024)

- [x] 2.1 Testes antes: abre para conta nova, avança e volta, pular, Esc, conta antiga, reabrir pelo evento, janela de 14 dias. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=welcome-tour`.
- [x] 2.2 `WelcomeTour` montado no `DashboardShell` (só com o menu principal) e botão "Rever a apresentação" em `/support`. Verificar com `yarn --cwd packages/frontend type-check`.
- [x] 2.3 Textos nos 7 idiomas com os rótulos do menu. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=messages`.

## 3. Verificação (executor: qa)

- [x] 3.1 No navegador: conta nova vê o tour; pular não volta depois de recarregar; "Rever a apresentação" abre de novo (capturas em `docs/pr-screenshots/tour/`).
- [ ] 3.2 Conferir em produção depois do deploy da release #1025.

## 4. Pendente (fora do escopo desta change)

- [ ] 4.1 Traduzir o `HelpForm` (títulos, botões, validação e estados) nos 7 idiomas. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=help-form`.
- [ ] 4.2 Bloquear a página `/users` para quem não é ADMIN (hoje o menu esconde, a API de listagem aceita ADMIN e SUPPORT e recusa USER, e a tela só carrega a lista para ADMIN). Verificar com um teste novo da página (`src/app/users/page.test.tsx`) que renderiza `/users` como USER e espera o redirecionamento ou o aviso de acesso negado, e como ADMIN e espera a lista: `yarn --cwd packages/frontend test --testPathPatterns=app/users`.
