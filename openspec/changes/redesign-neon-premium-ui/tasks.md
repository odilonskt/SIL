## 1. Spec e tokens
- [ ] 1.1 Esta change (proposal, spec, tasks)
- [ ] 1.2 `--success`, `--warning`, `glow-primary`, `gradient-primary-soft` em `globals.css`
- [ ] 1.3 Atualizar `minimal-ui-source.test.ts` conforme a proposal

## 2. Componentes
- [x] 2.1 `Alert` e `Badge` com variantes `success` e `warning`
- [x] 2.2 `app/not-found.tsx`, `app/error.tsx`, `app/loading.tsx`
- [x] 2.3 Trocar cores literais pelos tokens (status, register, reset-password, password-strength, avisos amber)

## 3. Páginas
- [x] 3.1 `AuthShell` com `BrandLogo`
- [x] 3.2 `/blog/[slug]` e `/status*` com SiteHeader/SiteFooter e `id` no main
- [x] 3.3 `/status` com estado "Verificando" inicial
- [x] 3.4 docs: `BrandLogo` no nav e `--color-fd-*` mapeados para `--primary`
- [x] 3.5 `id="conteudo-principal"` em help, blog, terms, privacy
- [x] 3.6 Hero com destaque neon e logo

## 4. Validação
- [ ] 4.1 `yarn type-check`, `yarn test`, `yarn lint` no frontend
- [ ] 4.2 Conferir no navegador `/`, `/login`, `/status`, `/blog/<slug>`, `/docs`, tema claro e escuro
