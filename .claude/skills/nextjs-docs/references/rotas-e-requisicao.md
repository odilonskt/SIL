# Rotas, navegação, Route Handlers, Proxy e APIs de requisição

Fontes (lidas em 2026-11-30, sem rótulo de versão; lastUpdated entre 2026-06 e 2026-11):
- https://nextjs.org/docs/app/getting-started/layouts-and-pages
- https://nextjs.org/docs/app/getting-started/linking-and-navigating
- https://nextjs.org/docs/app/getting-started/route-handlers
- https://nextjs.org/docs/app/getting-started/proxy
- https://nextjs.org/docs/app/api-reference/functions/cookies
- https://nextjs.org/docs/app/api-reference/functions/headers
- https://nextjs.org/docs/app/api-reference/file-conventions/page

## Layouts e pages
- Pastas definem segmentos da URL; `page` torna o segmento público; layout recebe `children`, preserva estado e não re-renderiza na navegação.
- Root layout é obrigatório e precisa de `<html>` e `<body>`. Layouts aninham pela hierarquia de pastas.
- Segmento dinâmico `[slug]`. `params` é Promise: `const { slug } = await params`.
- `searchParams` (só em page) é Promise e usá-lo torna a página dinâmica; é objeto simples, não `URLSearchParams`. Client: `use(searchParams)` ou o hook `useSearchParams`.
- Use a prop `searchParams` para carregar dados; `useSearchParams` quando só o cliente usa.
- Helpers globais `PageProps<'/blog/[slug]'>`, `LayoutProps<'/dashboard'>`, `RouteContext<'/users/[id]'>`; gerados por `next dev`, `next build` ou `next typegen`; rota estática resolve `params` para `{}`.

## Navegação
- `<Link>` (next/link) prefetcha quando entra no viewport e faz transição no cliente; `<a>` comum não prefetcha.
- Rota estática: prefetch completo. Rota dinâmica: sem prefetch, ou parcial se houver `loading.tsx`.
- `<Link prefetch={false}>` desliga; `useLinkStatus` dá feedback em rede lenta; `useRouter` para casos avançados.
- Dinâmica sem `generateStaticParams` cai em render por request.
- `window.history.pushState/replaceState` se integram ao router (`usePathname`/`useSearchParams` atualizam).
- `<Link>` é Client Component e precisa hidratar antes de prefetchar.

## Route Handlers (`route.ts`)
- Métodos: GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS; outro método devolve 405. Usam `Request`/`Response` (e `NextRequest`/`NextResponse`).
- Não pode haver `route` e `page` no mesmo nível de segmento; `route` não participa de layouts.
- Sem Cache Components: não cacheados por padrão; só GET opta por cache (ex.: `export const dynamic = 'force-static'`).
- Com Cache Components: GET segue o modelo das pages (prerender se não usar dado não cacheado/runtime). `use cache` não vale direto no corpo do handler: extraia um helper.
- O prerender para ao acessar request, `cookies()`, `headers()`, `connection()`, rede, banco, `Math.random()`.

## Proxy (ex-Middleware)
- Next 16: Middleware passou a se chamar Proxy. `proxy.ts` na raiz (ou em `src`), um por projeto; export `proxy` nomeado ou default; `config.matcher` filtra caminhos.
- Guia de upgrade 16: runtime é `nodejs` e não configurável; `edge` não é suportado no proxy (quem precisa de edge mantém `middleware`); `skipMiddlewareUrlNormalize` vira `skipProxyUrlNormalize`; o codemod faz o rename.
- Não é para fetch lento nem autorização completa (só checagem otimista). `use cache`, `use server` e opções de cache do `fetch` não têm efeito.
- Redirect simples: prefira `redirects` no next.config.

## cookies / headers
- `await cookies()` e `await headers()` (async; síncrono removido no 16). São APIs de runtime: fora de `<Suspense>` com Cache Components impedem o prerender; sem Cache Components tornam a rota dinâmica.
- `headers()` é só leitura. `cookies()`: `get`, `getAll`, `has`, `set`, `delete`.
- `set`/`delete` só em Server Function ou Route Handler (não durante o render; HTTP não permite depois do streaming iniciar). Em Server Action, set/delete re-renderiza a página atual.

Não verificado: se o projeto usa `middleware.ts` ou `proxy.ts` e como o next-intl 4 se encaixa (não lido); /docs/app/api-reference/file-conventions/proxy (matcher, produzir resposta) não foi lido; `dynamic = 'force-static'` com `cacheComponents` ligado (a página só mostra o exemplo no modelo sem ele).
