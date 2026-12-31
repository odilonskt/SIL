Executor: `frontend`. Ordem por valor entregue.

## 1. Compra e planos

- [ ] 1.1 Teste e textos de `billing-page.tsx`, `plans-section.tsx` e `session-required.tsx` para `messages`, 7 idiomas. Verificar com `yarn --cwd packages/frontend test billing plans session-required messages`
- [ ] 1.2 Trocas de `Pricing.*` e `Payments.*` da tabela. Verificar com `yarn --cwd packages/frontend test pricing messages`

## 2. Menu, lojas e cupons (depois das decisões 1 e 2)

- [ ] 2.1 Teste de vocabulário com lista de exceções. Verificar com `yarn --cwd packages/frontend test vocabulary` (falhando antes)
- [ ] 2.2 Demais linhas da tabela em `messages`, 7 idiomas. Verificar com `yarn --cwd packages/frontend test vocabulary messages`
- [ ] 2.3 Componentes fixos restantes e ajuda dos campos de terceiros. Verificar com `yarn --cwd packages/frontend test credentials connection-form help-center`
- [ ] 2.4 Se "Credenciais" mudar de nome, atualizar as mensagens do backend que a citam. Verificar com `grep -rn "em Credenciais" packages/backend/src` vazio e `yarn --cwd packages/backend test`

## 3. Fechamento

- [ ] 3.1 PR com antes e depois (prints em `docs/pr-screenshots/linguagem-simples/`) e o porquê; conferir árabe (RTL) e japonês. Verificar com `yarn --cwd packages/frontend test a11y`
