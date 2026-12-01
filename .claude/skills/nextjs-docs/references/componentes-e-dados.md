# Server/Client Components e busca de dados

Fontes (lidas em 2026-11-30, sem rótulo de versão no site; lastUpdated 2026-10-05 e 2026-09-01):
- https://nextjs.org/docs/app/getting-started/server-and-client-components
- https://nextjs.org/docs/app/getting-started/fetching-data

## Server vs Client
- Layouts e pages são Server Components por padrão.
- Client Component quando precisa de: state e event handlers (onClick, onChange), lifecycle (useEffect), APIs só do browser (localStorage, window), custom hooks.
- Server Component quando precisa de: ler banco/APIs perto da fonte, usar segredos sem expor, enviar menos JS, melhorar FCP e fazer streaming.
- `"use client"` no topo do arquivo, acima dos imports, declara a fronteira entre os grafos de módulos servidor e cliente.
- Tudo que o arquivo importa e os componentes que ele renderiza diretamente entram no bundle do cliente. Não precisa repetir a diretiva em cada componente.
- Server Components passados como `children`/props não entram no grafo do Client Component: são renderizados no servidor e chegam prontos.
- Para reduzir JS, marque só o arquivo do componente interativo (ex.: `<Search />`), não o layout inteiro.
- Props de Server para Client precisam ser serializáveis pelo React.
- Context não funciona em Server Components: crie um Client Component provider que aceita `children` e renderize-o no layout, o mais fundo possível (envolva `{children}`, não o `<html>`).
- Lib de terceiros que usa state mas não tem `"use client"`: embrulhe num Client Component próprio (`'use client'` + re-export).
- `server-only` / `client-only`: opcionais; importar o módulo errado vira erro de build. Só variáveis `NEXT_PUBLIC_` vão ao bundle; as outras viram string vazia no cliente.

## Como renderiza
- Servidor: Server Components viram RSC Payload; Client Components + payload prerenderizam o HTML.
- Primeira carga: HTML mostra prévia não interativa; payload reconcilia as árvores; JS hidrata.
- Navegações seguintes: payload é prefetchado e cacheado; Client Components renderizam só no cliente.

## Buscar dados
- Server Component async: `await fetch(...)` ou ORM/banco direto (credenciais não vão ao bundle). Continue autenticando e autorizando: https://nextjs.org/docs/app/guides/data-security
- `fetch` idêntico na mesma árvore é memoizado. `fetch` não é cacheado por padrão e bloqueia a renderização até terminar; para cachear use `use cache`, para streaming use `<Suspense>` (ver cache-e-revalidacao.md).
- Sem `fetch` (ORM/banco): embrulhe a função em `React.cache` para compartilhar o resultado na mesma request; escopo é só a request atual.
- Streaming: `loading.js` cobre a page inteira; `<Suspense>` é granular. Bots recebem a página completa, sem streaming.
- Client Component: React `use(promise)` (a promise vem do Server Component, sem `await`, dentro de `<Suspense>`) ou SWR/React Query.
- Sequencial (um depende do outro) vs paralelo: dois `await` seguidos no mesmo componente são sequenciais; dispare os `fetch` antes e use `Promise.all` (`Promise.allSettled` se uma falha não deve derrubar tudo).
- Preload: chame a função sem `await` antes do trabalho bloqueante; ela precisa deduplicar (fetch, `React.cache` ou `'use cache'`).

Não verificado: se o projeto usa `cacheComponents: true` (muda o que "fetch sem cache" significa; as páginas lidas descrevem esse modelo); o guia do modelo anterior (/docs/app/guides/caching-without-cache-components) não foi lido; /docs/app/guides/server-and-client-boundary não foi lido.
