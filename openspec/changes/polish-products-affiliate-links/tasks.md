## 0. Pré-requisitos (router)

- [ ] 0.1 Confirmar que `a11y-forms-live-regions-axe` terminou e que o PR #247 foi mergeado (`ui/load-error.tsx` e `lib/errors.ts` na branch). Verificar com `openspec list` e `git log --oneline -- packages/frontend/src/components/ui/load-error.tsx`.

## 1. Reproduzir e achar a origem do overlay (agente: frontend)

- [ ] 1.1 Subir só o frontend (sem backend), logar com sessão simulada e abrir `/products` e `/affiliate-links`; anotar qual chamada gera "Console AxiosError: Network Error" (hipótese: `console.error` em `auth-provider.tsx` ~147; outras: Header, notificações). Registrar o achado numa seção "Achado" no fim deste `tasks.md`. Verificar com `yarn dev:frontend` e o overlay no navegador.
- [ ] 1.2 Corrigir a origem (tratar o erro sem `console.error` do erro cru, ou adicionar o `catch` ausente) e cobrir com teste. Verificar com `yarn --cwd packages/frontend test auth-provider`.

## 2. Testes primeiro (agente: frontend)

- [ ] 2.1 Estender `products-list.test.tsx`: erro de rede (`api.get` rejeita com `Network Error`), retry, vazio sem filtro vs. com filtro, feedback de excluir/ativar. Verificar com `yarn --cwd packages/frontend test products-list`.
- [ ] 2.2 Criar `affiliate-links-list.test.tsx`: sucesso, skeleton, vazio com botão, erro de rede, retry, copiar. Verificar com `yarn --cwd packages/frontend test affiliate-links-list`.

## 3. /affiliate-links (agente: frontend)

- [ ] 3.1 Extrair `use-affiliate-links.ts` (links, analytics, tags, produtos, carga, retry) no padrão de `use-products-list.ts`, usando `getApiErrorStatus` para distinguir rede de erro HTTP. Verificar com `yarn --cwd packages/frontend test affiliate-links-list`.
- [ ] 3.2 Extrair subcomponentes (lista de links, cartões de analytics), skeleton e estado vazio com botão; trocar o `Alert` por `LoadError`; manter o `LiveRegion`. Verificar com `yarn --cwd packages/frontend type-check` e `yarn --cwd packages/frontend lint:check`.

## 4. /products (agente: frontend)

- [ ] 4.1 `LoadError` com retry no lugar do `Alert`; estado vazio com convite; feedback de excluir e ativar/aprovar anunciado via `LiveRegion`; sem filtro no cliente. Tokens semânticos; textos em pt fixo. Verificar com `yarn --cwd packages/frontend test products-list` e `yarn --cwd packages/frontend type-check`.

## 5. Verificação final

- [ ] 5.1 Suíte, `type-check` e `lint:check` do frontend passam e as duas rotas, sem backend, não mostram o overlay. Verificar com `yarn --cwd packages/frontend test`.

## Workflow follow-up

Depois de implementar: `qa` valida os cenários (inclusive sem backend), `devops` analisa o impacto (nenhum esperado) e a change é arquivada após a revisão.
