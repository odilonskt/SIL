# Cache e revalidação

Fontes (lidas em 2026-11-30; lastUpdated 2026-11-18; as duas páginas descrevem o modelo Cache Components):
- https://nextjs.org/docs/app/getting-started/caching
- https://nextjs.org/docs/app/getting-started/revalidating
- https://nextjs.org/docs/app/guides/upgrading/version-16 (seção Caching APIs, Next 16)

## Versão
- Cache Components chegou no 16.0.0 (`cacheComponents: true` no next.config; substitui `experimental.ppr`, `experimental.dynamicIO` e `experimental.useCache`, removidos no 16).
- Ativar não é só renomear: pode surfar erros de dado não cacheado fora de `<Suspense>`.
- `partialPrefetching: true` aparece junto na página de cache; sem setar, loga aviso. A página diz que ambos virarão padrão na próxima major.
- Sem `cacheComponents`: guia "modelo anterior" em /docs/app/guides/caching-without-cache-components (não lido).

## `use cache`
- Cacheia o retorno de funções/componentes async. Nível dado (`getUsers()`) ou UI (componente/page/layout). No topo do arquivo, cacheia todos os exports.
- Argumentos e valores capturados do escopo compõem a chave do cache.
- Recomendado sempre junto de `cacheLife` (sem ele vale o perfil `default`). `cacheLife`/`cacheTag` são estáveis no 16, sem prefixo `unstable_`: `import { cacheLife, cacheTag } from 'next/cache'`.
- Perfis (stale / revalidate / expire): default 5m/15m/nunca; seconds 30s/1s/60s; minutes 5m/1m/1h; hours 5m/1h/1d; days 5m/1d/1w; weeks 5m/1w/30d; max 5m/30d/1y.
- Cache "curto" (perfil `seconds`, `revalidate: 0` ou `expire` < 5 min) fica fora do prerender e vira buraco dinâmico.
- Padrão em memória por instância, não persiste em serverless; `'use cache: remote'` usa cache handler compartilhado; `'use cache: private'` guarda só no browser e pode ler cookies/headers/searchParams.
- Entradas valem por deploy: a chave inclui o build id.

## Dinâmico, runtime e Suspense
- Dado fresco por request: sem `use cache`, dentro de `<Suspense fallback>`; o fallback vai no shell estático.
- APIs de runtime (`cookies`, `headers`, `searchParams`, `params` dinâmico) fora de Suspense impedem o prerender (insight "blocking-route").
- Leia o runtime num componente e passe o valor como argumento para uma função `use cache`.
- `Math.random()`, `Date.now()`, `crypto.randomUUID()`: `await connection()` + Suspense para valor por request, ou `use cache` para um valor compartilhado.
- Quanto mais fundo o `await params`, maior o shell estático (passe a promise adiante).

## Revalidar
- Tempo: `cacheLife`. Sob demanda: `cacheTag` + `revalidateTag` / `updateTag` / `revalidatePath`.
- `revalidateTag(tag, 'max')`: 2º argumento obrigatório no 16 (forma de 1 arg deprecada, erro de TS); stale-while-revalidate; Server Action ou Route Handler.
- `updateTag(tag)`: expira na hora (read-your-own-writes); SÓ em Server Action; também atualiza a rota chamadora.
- `revalidatePath('/rota')`: invalida a rota inteira; a doc prefere tags por serem mais precisas.
- `refresh()` (de `next/cache`, Server Action): atualiza o router do cliente; não revalida dado com tag.
- CMS: `cacheTag` + `cacheLife('max')` e webhook chamando `revalidateTag`.

Não verificado: em qual 16.x `partialPrefetching` e `use cache: private/remote` entraram (a página não diz; o projeto usa ^16.4.6); a página de referência `use cache` (/docs/app/api-reference/directives/use-cache) não foi lida.
