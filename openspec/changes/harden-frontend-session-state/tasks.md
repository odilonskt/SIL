# Tasks

Executor: `frontend`. Modo profundo: QA obrigatório (auth e sessão) e `security` antes do PR. Rode o Node a partir do
Windows (`CLAUDE.md`).

## 0. Pré-requisito e decisões
- [ ] 0.1 Confirmar o estado das tasks 5.2/5.3 de `harden-frontend-headers-and-csp` (CSP imposta). Esta change não as executa. Verificar com `grep -n "Report-Only" packages/frontend/src/proxy.ts`
- [ ] 0.2 **[HUMANO]** Decidir D3 (cookie de indício), D4 (endpoint de CSP) e D5 (`no-store`). Cada "sim" vira uma change de backend. Verificar com a decisão registrada em `design.md`

## 1. Testes primeiro
- [ ] 1.1 `components/auth/auth-provider.test.tsx`: logout com 200, 401, rede e 500. Canal publica só `{type}`. Recepção de `logout`/`login`. `pageshow` com `persisted` e 401. `/auth/me` com outro `id`. Verificar com `yarn --cwd packages/frontend test auth-provider` falhando
- [ ] 1.2 `home-json-ld.test.tsx`: mensagem simulada com `</script>`. Verificar com `yarn --cwd packages/frontend test home-json-ld` falhando
- [ ] 1.3 `src/security-guards.test.ts`: chaves de armazenamento permitidas, `dangerouslySetInnerHTML` em 2 arquivos, sem `console.*` com o objeto de erro. Verificar com `yarn --cwd packages/frontend test security-guards` falhando nos dois `console.error`

## 2. Implementação
- [ ] 2.1 `lib/auth-channel.ts` (publicar/ouvir, sem dados) e `logout` com recarga completa e alerta de falha em `auth-provider.tsx`/`avatar-dropdown.tsx`, com texto nos 7 `messages/*.json`. Verificar com `yarn --cwd packages/frontend test auth-provider`
- [ ] 2.2 `pageshow` no `dashboard-shell.tsx` chamando `refreshUser` com tratamento de 401 e de `id` diferente. Verificar com `yarn --cwd packages/frontend test auth-provider dashboard-shell`
- [ ] 2.3 Escape `"\\u003c"` em `home-json-ld.tsx`. Verificar com `yarn --cwd packages/frontend test home-json-ld`
- [ ] 2.4 Remover os `console.error` com o objeto de erro (`auth-provider.tsx:161`, `avatar-dropdown.tsx:38`). Verificar com `yarn --cwd packages/frontend test security-guards`

## 3. Verificação
- [ ] 3.1 Verificar com `yarn --cwd packages/frontend type-check`, `test` e `lint`
- [ ] 3.2 **[qa]** E2E com `playwright-cli`: duas abas, Voltar depois de sair, conta A → sair → conta B, rede bloqueada no logout. Verificar com o `QA VERDICT: PASS`
- [ ] 3.3 **[security]** Revisão do diff. Verificar com `SECURITY VERDICT` sem achado alto

## Dependências de backend (changes próprias, se aprovadas)
- D3 cookie `sil_session`, D4 `POST /csp-reports`, D5 `Cache-Control: no-store`. Tasks pendentes do backend em `harden-frontend-headers-and-csp` (1.5 e 3.3, `@IsUrl` https) continuam lá.
