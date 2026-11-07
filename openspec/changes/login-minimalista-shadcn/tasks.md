## 1. Spec e inventário (executor: frontend)

- [x] 1.1 Inventário: `login-form.tsx`, `auth-shell.tsx`, `auth-visual-panel.tsx`, `oauth-buttons.tsx`, testes do Login e usos compartilhados (`register-form.tsx` usa `OAuthButtons` e `AuthVisualPanel`; `AuthShell` também). Verificar com `grep -rn "AuthVisualPanel\|AuthShell\|OAuthButtons" packages/frontend/src`.
- [x] 1.2 Esta change commitada antes do código. Verificar com `git log --oneline -- openspec/changes/login-minimalista-shadcn`.

## 2. Testes primeiro (executor: frontend)

- [ ] 2.1 Atualizar `login-form.test.tsx`: `h1` "Entrar" único, campos com label, três links sociais com nome "Continuar com ...", separador, links `/forgot-password` e `/register`, links `/terms` e `/privacy`, `role="alert"`, botão desabilitado "Entrando...", 2FA com `h1` único; remover o mock de `AuthVisualPanel` (não é mais usado pelo Login). Verificar com `yarn -s jest src/components/auth/login-form` (falha antes da implementação).
- [ ] 2.2 `oauth-buttons.test.tsx` (novo): `layout` padrão em 3 colunas e `stacked` em coluna única; `disabled` remove o `href`. `auth-shell.test.tsx`: `hideBrand` não renderiza a marca. Verificar com `yarn -s jest src/components/auth`.

## 3. Implementação (executor: frontend)

- [ ] 3.1 `ui/card.tsx` (`CardTitle as`), `auth-shell.tsx` (`hideBrand`), `oauth-buttons.tsx` (`layout`), sem mudar os padrões. Verificar com `yarn -s jest src/components/auth src/components/ui` e `yarn -s type-check`.
- [ ] 3.2 Reescrever a apresentação de `login-form.tsx` (cartão, separador, rodapé, 2FA no mesmo cartão) sem mexer em schemas, handlers e chamadas ao `useAuth`. Verificar com `yarn -s jest src/components/auth/login-form src/test-utils` (inclui o teste axe do login) e `grep -nE "bg-(gray|white|black)|text-(white|black)|gradient|animate-|slide-in" packages/frontend/src/components/auth/login-form.tsx` (só o spinner).

## 4. Verificação final (executor: frontend)

- [ ] 4.1 `yarn -s type-check`, `yarn -s eslint` e prettier nos arquivos tocados, e a suíte inteira `yarn -s jest`. Declarar o que não foi rodado (build, navegador, axe real, RTL visual).
- [ ] 4.2 PR com `Refs #132` (nunca `Closes`), citando a mudança de direção pedida pelo dono.
