Executor: `frontend`. Ordem por valor entregue. Testes antes do código.

## 0. Entregar o que já está pronto

- [ ] 0.1 **[HUMANO]** Release de `develop` para `main` (#1116 e #1124) e conferir `/precos` publicado. Verificar com `git merge-base --is-ancestor 6949d72d origin/main`

## 1. Fatia 1 (PR #1128)

- [ ] 1.1 Esqueleto em `/precos` no lugar do "…". Verificar com `yarn --cwd packages/frontend test pricing`
- [ ] 1.2 `SessionRequired` envia `next` com a página atual, validado por `safeRedirect`. O PR #1128 fez só a tela de assinatura; faltam as outras. Verificar com `yarn --cwd packages/frontend test session-required`
- [x] 1.3 Próximo passo após o pagamento confirmado (conectar um canal ou criar um link) e "Escolher outro plano", 7 idiomas (PR #1128)
- [ ] 1.4 Botão de consultar de novo quando a confirmação estoura o tempo, 7 idiomas. Verificar com `yarn --cwd packages/frontend test billing messages`

## 2. Próxima ação em cada tela

- [ ] 2.1 Lojas → gerar link → composer, e item de plano no menu. Verificar com `yarn --cwd packages/frontend test credentials affiliate-links app-sidebar messages`
- [ ] 2.2 Estados vazios e bloqueios restantes com a saída certa. Verificar com `yarn --cwd packages/frontend test`

## 3. Cartões de integração

- [ ] 3.1 Frase e categoria nos cartões de `/settings/mcp` e de lojas, 7 idiomas. Verificar com `yarn --cwd packages/frontend test mcp-page credentials messages`
- [ ] 3.2 Criar chave dentro do painel do assistente. Verificar com `yarn --cwd packages/frontend test mcp-page api-keys`

## 4. Fechamento

- [ ] 4.1 PR com antes e depois (prints em `docs/pr-screenshots/fluxo-de-compra/`, 390 e 1280 px, claro e escuro) e o porquê de cada mudança. Verificar com `yarn --cwd packages/frontend test a11y`, `yarn --cwd packages/frontend type-check` e `yarn --cwd packages/frontend build`
