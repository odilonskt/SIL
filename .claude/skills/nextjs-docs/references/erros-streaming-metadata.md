# Erros, loading/streaming (mecanismo) e metadata

Fontes (lidas em 2026-11-30, sem rótulo de versão; lastUpdated 2026-10-15, 2026-11-06 e 2026-08-25):
- https://nextjs.org/docs/app/getting-started/error-handling
- https://nextjs.org/docs/app/api-reference/file-conventions/loading
- https://nextjs.org/docs/app/getting-started/metadata-and-og-images
Padrões de skeleton/spinner: skills `skeleton-por-pagina` e `tipo-de-loading` (não duplicar aqui).

## Erros esperados vs exceções
- Esperados (validação, request que falhou): modele como valor de retorno, sem try/catch nem throw. Server Function + `useActionState` devolve `{ message }`; Server Component renderiza mensagem ou `redirect`.
- Exceções não previstas: lance o erro; o error boundary mais próximo captura.
- `notFound()` (de next/navigation) + `not-found.js` do segmento mostram 404.
- `error.js`: `'use client'` obrigatório; boundary do segmento; erros sobem ao pai mais próximo. Na página lida, as props são `error` e `retry` (botão chama `retry()`).
- `catchError` (de `next/error`) cria boundary de componente, para embrulhar qualquer parte da árvore.
- Boundary não pega erro em event handler nem em código async: capture e guarde em state. Erro dentro de `startTransition` sobe ao boundary.
- `global-error.js` na raiz de `app/`: substitui o root layout, então define seu próprio `<html>` e `<body>`; vale também com i18n.

## loading.js e Suspense (mecanismo)
- `loading.js` fica aninhado dentro de `layout.js` e embrulha `page.js`, `not-found.js` e layouts filhos num `<Suspense>`. NÃO embrulha `layout.js`, `template.js` nem `error.js` do mesmo segmento.
- Layout que acessa dado não cacheado/runtime não cai no `loading.js` do segmento: a navegação bloqueia (sem Cache Components) ou dá erro de build (com). Mova o fetch para `page.js` ou envolva o acesso em `<Suspense>` próprio.
- O fallback é prefetchado (navegação imediata, interrompível, layouts seguem interativos), salvo prefetch incompleto.
- Status: resposta em streaming começa com 200; `redirect`/`notFound`/`forbidden`/`unauthorized` podem ser streamados; 404 em stream leva `<meta name="robots" content="noindex">`. Para 404 real, cheque antes do stream (Proxy, rápido).
- Não suportado em static export. Alguns browsers só mostram o stream após 1024 bytes.

## Metadata
- Só em Server Components: `export const metadata: Metadata` (estático) ou `generateMetadata({ params, searchParams }, parent)` (dinâmico; `params` e `searchParams` são Promises).
- Sempre presentes: meta charset e viewport.
- Páginas dinâmicas fazem streaming de metadata; desligado para bots/crawlers (Twitterbot, Slackbot, Bingbot por User-Agent); ajuste por `htmlLimitedBots`. Prerenderizadas resolvem no build.
- Mesmo dado em metadata e page: `React.cache` para executar uma vez.
- Arquivos: `favicon.ico`, `icon`, `apple-icon`, `opengraph-image`, `twitter-image`, `robots.txt`, `sitemap.xml`; o mais profundo vence. OG dinâmico: `ImageResponse` de `next/og`; só flexbox e subconjunto de CSS (sem grid).

Não verificado: se `error.js` aceita `reset` além de `retry` e em que versão mudou (a página lida só mostra `retry`; confira o tipo em node_modules/next); /docs/app/api-reference/file-conventions/error, /docs/app/api-reference/functions/generate-metadata e /docs/app/guides/streaming não foram lidas.
