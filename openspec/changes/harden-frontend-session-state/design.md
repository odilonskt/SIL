## Context

O `AuthProvider` (`components/auth/auth-provider.tsx`) guarda `user` em `useState`. Não existe cache global de dados (sem
`QueryClient` montado), então o estado de outra conta só sobrevive em componentes montados, no Router Cache do Next e no
bfcache do navegador. O cookie de sessão é `httpOnly` e pertence à origem da API. O frontend não consegue lê-lo nem
apagá-lo.

## Decisions

### D1. Recarga completa em vez de limpar estado por componente
- Escolhido: depois de logout bem-sucedido, `window.location.replace("/login")`. Isso descarta toda a memória JS, o Router
  Cache e o histórico da página atual (`replace`). Logo depois de um login, `router.push` continua, porque o estado
  anterior já foi descartado no logout ou na recarga.
- Descartado: invalidar componente a componente ou chamar `router.refresh()`. Exige lembrar de cada estado novo e não
  limpa o bfcache.

### D2. `BroadcastChannel` sem dados
Mensagens `{ type: "logout" }` e `{ type: "login" }`, sem id, e-mail ou nome. Quem recebe faz recarga completa (`logout`
vai para `/login`, `login` recarrega a rota atual). Navegador sem `BroadcastChannel`: nada é enviado, e a aba continua
coberta pelo 401 do interceptor na próxima chamada. Não há fallback por `localStorage`.

### D3. Proteção de rota no servidor depende do backend (sem fachada no cliente)
O `proxy.ts` do Next não vê o `access_token`, porque o cookie é *host-only* da API. Opções para o backend:
- (A) Cookie de indício `sil_session=1`, sem token, `Secure`, `SameSite=Lax`, `Domain` do domínio registrável comum,
  posto e apagado junto com o `access_token`. O `proxy.ts` redireciona para `/login` quando ele falta. É só UX: forjar o
  indício só mostra o esqueleto da tela, e todas as chamadas continuam dando 401.
- (B) Pôr `Domain` no próprio `access_token`. Descartado: amplia o envio do token para todo subdomínio.
- (C) Manter como está (redirect no cliente).
Até a decisão, nada muda.

### D4. Relatório de CSP depende do backend
Contrato proposto: `POST /api/v1/csp-reports`, `@Public`, com throttling nos dois throttlers, `Content-Type:
application/csp-report` ou `application/reports+json`, corpo ≤ 8 KB, sem armazenar a URL completa com query (pode conter
dado pessoal). Só com o endpoint pronto o `buildCsp` ganha `report-to`/`report-uri`.

### D5. `Cache-Control: no-store` é do backend
Respostas autenticadas da API devem trazer `Cache-Control: no-store` (interceptor global do Nest). O HTML do Next já é
dinâmico por causa do nonce (`harden-frontend-headers-and-csp`, Cloudflare sem cache de HTML). O frontend cobre o bfcache
com o `pageshow` (D1), mas não compensa um cache de resposta da API.

### D6. Guardas por teste de código-fonte
Mesmo padrão de `minimal-ui-source.test.ts`: varrer `src/` (sem testes) e falhar com o caminho exato. Listas permitidas:
armazenamento só com a chave `theme` (mais `sil-analytics-session` e `sil-consent` quando
`add-product-analytics-and-usage` entrar); `dangerouslySetInnerHTML` só em `ui/chart.tsx` e `home/home-json-ld.tsx`.

## Risks / Trade-offs
- A recarga completa custa um carregamento a mais no logout. É aceitável e é a garantia mais simples.
- Duas abas recarregando ao mesmo tempo podem gerar dois `/auth/me`. Volume desprezível.
- O alerta de falha de logout pode irritar quem está offline. É melhor do que fingir que saiu com o cookie ainda válido.

## Migration Plan
Testes primeiro, depois o logout, as abas e o bfcache (um commit), o JSON-LD (outro) e as guardas (outro). Rollback: reverter
o commit. Sem dado, migration ou env.
