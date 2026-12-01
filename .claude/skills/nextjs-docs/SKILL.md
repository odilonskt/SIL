---
name: nextjs-docs
description: Índice da documentação oficial do Next.js 16 (App Router) para a mecânica do framework. Use ao decidir Server vs Client Component ou "use client", cache e revalidação (use cache, revalidateTag, updateTag), Route Handler, proxy (ex-middleware), Server Action, params/cookies/headers assíncronos, error.js/not-found/global-error, metadata, variáveis NEXT_PUBLIC_, next/image ou ao atualizar o Next.
---

# Next.js 16 (App Router): índice da doc oficial

Base: nextjs.org/docs lido em 2026-11-30. As páginas não trazem rótulo de versão, mas citam Next 16 (guia de upgrade cita 16.4.0). Não cobre performance de React nem skeleton/loading: veja as skills `vercel-react-best-practices`, `skeleton-por-pagina`, `tipo-de-loading`. Leia só a referência da tarefa.

| Tarefa | Referência |
| --- | --- |
| Server vs Client, `"use client"`, context, lib de terceiros | references/componentes-e-dados.md |
| Buscar dados, streaming, `React.cache`, paralelo vs sequencial | references/componentes-e-dados.md |
| `use cache`, `cacheLife`, `cacheTag`, `cacheComponents` | references/cache-e-revalidacao.md |
| `revalidateTag`, `updateTag`, `revalidatePath`, `refresh` | references/cache-e-revalidacao.md |
| Layouts, pages, `params`/`searchParams`, `PageProps` | references/rotas-e-requisicao.md |
| `Link`, prefetch, navegação | references/rotas-e-requisicao.md |
| `route.ts` (Route Handler) | references/rotas-e-requisicao.md |
| `proxy.ts` (ex-middleware) | references/rotas-e-requisicao.md |
| `cookies()`, `headers()` | references/rotas-e-requisicao.md |
| `error.js`, `not-found`, `global-error`, `catchError` | references/erros-streaming-metadata.md |
| `loading.js` e Suspense (mecanismo) | references/erros-streaming-metadata.md |
| `metadata`, `generateMetadata`, OG image | references/erros-streaming-metadata.md |
| Server Action, `'use server'`, formulários | references/acoes-env-imagem-upgrade.md |
| `.env`, `NEXT_PUBLIC_` | references/acoes-env-imagem-upgrade.md |
| `next/image`, `remotePatterns` | references/acoes-env-imagem-upgrade.md |
| Atualizar para o Next 16, codemods | references/acoes-env-imagem-upgrade.md |

## 10 armadilhas (fato da doc + fonte)

1. `params`, `searchParams`, `cookies()`, `headers()`, `draftMode()` só existem async; o acesso síncrono foi removido no 16. Fonte: nextjs.org/docs/app/guides/upgrading/version-16
2. `revalidateTag` exige 2o argumento no 16 (`revalidateTag('x', 'max')`); `updateTag` só funciona em Server Action. Fonte: nextjs.org/docs/app/getting-started/revalidating
3. Middleware virou `proxy` no 16; runtime nodejs, sem edge; `use cache` e cache de `fetch` não têm efeito nele. Fonte: nextjs.org/docs/app/getting-started/proxy
4. Server Functions são alcançáveis por POST direto: cheque auth dentro de cada uma. Fonte: nextjs.org/docs/app/getting-started/mutating-data
5. `redirect()` lança exceção; revalide antes dele. Fonte: nextjs.org/docs/app/getting-started/mutating-data
6. `use cache` não vale direto no corpo de um Route Handler; extraia um helper. Fonte: nextjs.org/docs/app/getting-started/route-handlers
7. `NEXT_PUBLIC_` é inlined no `next build` e fica congelado; `process.env[nome]` dinâmico não é inlined. Fonte: nextjs.org/docs/app/guides/environment-variables
8. `"use client"` leva ao bundle tudo que o arquivo importa; props para Client Component precisam ser serializáveis. Fonte: nextjs.org/docs/app/getting-started/server-and-client-components
9. Com `cacheComponents`, dado não cacheado ou runtime fora de `<Suspense>` bloqueia o prerender; layout assim não cai no `loading.js` do segmento. Fontes: nextjs.org/docs/app/getting-started/caching e nextjs.org/docs/app/api-reference/file-conventions/loading
10. `next/image` no 16: `qualities` padrão `[75]`, `priority` deprecado (use `preload`), `domains` deprecado (use `remotePatterns`). Fonte: nextjs.org/docs/app/api-reference/components/image

## No SIL (conferido em `packages/frontend`, 2026-11-30)
- Já existe `src/proxy.ts` (não `middleware.ts`); `error.tsx` recebe `retry`, como a doc do 16.
- `next.config` tem `reactCompiler: true` e o plugin do next-intl; **não** liga `cacheComponents`, então `use cache` não vale aqui até alguém ligar.

Cada referência termina com "Não verificado": o que a doc lida não confirmou. Não o trate como fato.
