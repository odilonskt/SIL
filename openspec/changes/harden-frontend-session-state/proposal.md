## Why

Modo **profundo** (`AGENTS.md`), porque toca auth e sessão. Escopo: só `packages/frontend`. O que depende do backend vira
contrato documentado em `design.md`, nunca uma proteção de fachada no cliente.

### Contexto: o que já está em `develop` (`harden-frontend-headers-and-csp`, PR `feat/frontend-security-headers`)

CSP com nonce por requisição em `src/proxy.ts` (`buildCsp`), headers fixos em `next.config.ts`, `safeImageUrl`,
`safeRedirect`/`safeExternalRedirect` (usados em `auth-provider.tsx`, `connections-section.tsx` e `billing-page.tsx`),
`TRUST_PROXY_HEADERS`, erros do backend limitados (`lib/errors.ts`), cookies `NEXT_LOCALE` e sidebar com `SameSite`/`Secure`,
e a auditoria de `NEXT_PUBLIC_*`. Esta change **não repete** nenhum desses itens.

### Auditoria (feita em 2026-11-06, código de `develop`)

| Item | Estado atual | Lacuna? |
|---|---|---|
| Onde fica o token | Cookie `access_token` `httpOnly`, `sameSite: 'strict'`, `secure` em produção, posto pelo backend (`auth.controller.ts:277-283`). O corpo de login, cadastro e 2FA devolve só `{ message, user }` | Não |
| `localStorage`/`sessionStorage` | Só `animated-theme-toggler.tsx:225` (`theme`, não sensível) | Falta só uma guarda que impeça regressão |
| `dangerouslySetInnerHTML` | `ui/chart.tsx:96` e **`home/home-json-ld.tsx:27`**. O segundo foi adicionado depois da spec de headers, que diz "única ocorrência é chart.tsx" | **Sim**: o escape `replaceAll("<", "<")` não faz nada (no código-fonte, `"<"` já é `<`). O teste passa só porque as mensagens não têm `<`. Risco baixo (o texto vem de `messages/*.json`, não do usuário), mas a defesa declarada não existe |
| CSP | `Content-Security-Policy-Report-Only` (`proxy.ts:40`). Tasks 5.2 e 5.3 da change de headers ainda abertas | Concluir lá. Aqui só como pré-requisito |
| Relatório de violação de CSP | Inexistente | Depende de backend (D4) |
| Proteção de rota | Só no cliente (`AuthProvider`). O cookie é *host-only* da API, então o `proxy.ts` do Next não o enxerga | Depende de backend (D3). Não fazer nada só no cliente |
| Logout | `logout()` faz `await api.post("/auth/logout")` antes de `setUser(null)`. Se a chamada falha, a UI continua logada e `avatar-dropdown.tsx:38` só faz `console.error` | **Sim** |
| Limpeza de estado ao sair ou trocar de conta | `router.push("/login")` mantém em memória o estado dos componentes e o Router Cache do Next. Outras abas continuam mostrando os dados da conta anterior até a próxima chamada dar 401. Voltar no navegador (bfcache) reexibe o dashboard | **Sim** |
| Sessão expirada | O interceptor de `lib/api.ts` faz `window.location.href = "/login"` (recarga completa) | Não |
| Cache de respostas autenticadas | O backend usa `helmet`, sem `Cache-Control: no-store` | Depende de backend (D5) |
| `NEXT_PUBLIC_*` | Só valores públicos. `NEXT_PUBLIC_GA_ID` e `NEXT_PUBLIC_SENTRY_DSN` estão declarados, mas nenhum script os carrega | Não (`add-product-analytics-and-usage` não carrega terceiros) |
| `console.*` | `auth-provider.tsx:161` e `avatar-dropdown.tsx:38` logam o objeto de erro do axios inteiro (inclui `config`, URL e corpo) | **Sim**, baixa gravidade |
| Redirect | `safeRedirect` cobre os 3 destinos. O 401 vai para o fixo `/login` | Não |

## What Changes

- **Logout confiável:** sucesso ou 401 → limpa o estado e faz recarga completa (`location.replace("/login")`). Falha de rede
  ou 5xx → mostra um `Alert` com "Tentar novamente" e **não** finge que saiu (o cookie `httpOnly` só pode ser apagado
  pelo backend).
- **Sincronização entre abas:** `BroadcastChannel("sil-auth")` avisa `logout` e `login`, sem nenhum dado do usuário. As
  outras abas recarregam.
- **bfcache e troca de conta:** no `pageshow` com `persisted`, o shell autenticado confere `/auth/me` de novo. Com 401, vai
  para `/login`. Com outro `id`, recarrega.
- **JSON-LD:** escape real (`"\\u003c"`), com teste que injeta `</script>`. `home-json-ld.tsx` entra na lista permitida de
  `dangerouslySetInnerHTML`.
- **Guardas de regressão por teste:** só chaves permitidas em armazenamento do navegador, e nenhum `console.*` com o objeto
  de erro bruto.
- **Contratos de backend documentados (D3 a D5)**, sem implementação no cliente.

## Capabilities

### New Capabilities
- `frontend-session-hygiene`: limpeza de estado no logout, entre abas e no bfcache, armazenamento e log sem dado
  sensível, e JSON-LD com escape correto.

### Modified Capabilities
- Nenhuma em `openspec/specs/`. `frontend-security-headers` só existe como delta não arquivado. O cenário "única
  ocorrência é chart.tsx" daquela change fica desatualizado pelo JSON-LD (ver Perguntas abertas 4).

## Impact

- **Regras e specs afetadas:** `CLAUDE.md` ("Roles, permissions and ownership are enforced on the server"),
  `frontend-security-headers` (CSP, garantias preservadas), `frontend-user-facing-errors` (`harden-screen-errors-and-a11y`),
  `docs/WORKFLOW.md` (QA obrigatório em auth/sessão, `security` revisa).
- **Código (fase 2):** `components/auth/auth-provider.tsx`, `components/auth/avatar-dropdown.tsx`,
  `components/layout/dashboard-shell.tsx`, `components/home/home-json-ld.tsx`, novo `lib/auth-channel.ts` e testes
  (`auth-provider.test.tsx`, `home-json-ld.test.tsx`, `src/security-guards.test.ts`), e `messages/*.json` (texto do erro
  de logout).
- **Sem** env nova, dependência, migration nem mudança de backend nesta change.
- **Fora de escopo:** impor a CSP (task 5.3 da change de headers), HSTS/nginx, `img-src` (D4 daquela change), CSRF (o
  cookie `strict` + CORS é do backend), refresh token e MFA.

## Plano de testes

- Unidade: `auth-provider.test.tsx` cobre logout com 200, 401, rede e 500, o `BroadcastChannel` simulado (sem dados do
  usuário na mensagem), `pageshow` com `persisted` e 401, e `/auth/me` com outro `id`. `home-json-ld.test.tsx` injeta
  `</script><script>` numa mensagem simulada. `security-guards.test.ts` varre `src/` atrás de chaves de armazenamento,
  `dangerouslySetInnerHTML` fora da lista permitida e `console.*(…error)`.
- E2E (`qa`, `playwright-cli`): duas abas logadas, sair numa e a outra cai em `/login`. Sair e apertar Voltar não mostra
  dados. Entrar como A, sair, entrar como B: nenhuma tela mostra dados de A. Rede bloqueada no logout mostra o alerta.
- Revisão: o agente `security` emite `SECURITY VERDICT` antes do PR.

## Perguntas abertas (decisão humana)

1. **Proteção de rota no servidor (D3):** o backend aceita o cookie de indício `sil_session=1` (não sensível, mesmo
   domínio registrável) para o `proxy.ts` redirecionar visitante sem sessão? Ou o redirect continua só no cliente? Não é
   segurança de dados (o backend já protege tudo), é UX.
2. **Endpoint de relatório de CSP (D4):** criar `POST /api/v1/csp-reports` (público, com throttling) antes de impor a
   CSP, ou impor sem relatório?
3. **`Cache-Control: no-store` (D5)** em todas as respostas autenticadas da API: aprovar a change de backend?
4. Atualizar o cenário "única ocorrência é chart.tsx" de `harden-frontend-headers-and-csp` para incluir o JSON-LD (edição
   daquela change, fora do escopo desta fase).
