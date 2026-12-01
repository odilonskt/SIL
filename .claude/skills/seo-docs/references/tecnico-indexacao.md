# Indexação e técnica (lido em 2026-11-30)

`G` = https://developers.google.com/search/docs . `N` = https://nextjs.org/docs/app . As páginas do Google não mostram data de atualização.

## Fatos do Google
- Sem garantia: "não há garantia de que um site entre no índice"; efeitos levam de horas a meses. `G/fundamentals/seo-starter-guide`
- Título único por página, descrição curta e única, links com texto descritivo, `alt` nas imagens, uma URL por conteúdo (redirecionar ou usar canonical). Ordem e número de headings não importam para a Busca. Mesma página.
- robots.txt: na raiz do host, UTF-8, grupos com `user-agent`, `allow`, `disallow`, `sitemap` (URL completa). Um agente casa só o grupo mais específico. Serve para controlar tráfego de rastreio, não para esconder página: a URL bloqueada pode aparecer sem descrição. `G/crawling-indexing/robots/create-robots-txt`, `G/crawling-indexing/robots/intro`
- `noindex`: `<meta name="robots" content="noindex">` ou `X-Robots-Tag: noindex`; a página não pode estar bloqueada no robots.txt, senão a regra não é lida. `noindex` no robots.txt não é suportado. `G/crawling-indexing/block-indexing`
- Sitemap: XML, RSS ou texto; até 50 MB ou 50.000 URLs; URLs absolutas; `lastmod` só se exato; `priority` e `changefreq` ignorados; envio por Search Console ou linha `Sitemap:` no robots. É só uma dica. `G/crawling-indexing/sitemaps/build-sitemap`
- Canonical: redirecionamento (mais forte), `rel="canonical"` (absoluto, em HTML ou cabeçalho) e sitemap (mais fraco). Não use `noindex` para escolher canonical dentro do site. Com hreflang, o canonical fica na mesma língua. `G/crawling-indexing/consolidate-duplicate-urls`
- JavaScript: Chromium atual, fila de renderização; links só valem como `<a href>`; canonical por JS deve bater com o do HTML; `noindex` no HTML pode impedir a renderização; use 404 real, não soft 404. SSR continua útil. `G/crawling-indexing/javascript/javascript-seo-basics`
- Core Web Vitals: LCP até 2,5 s, INP abaixo de 200 ms, CLS abaixo de 0,1; fazem parte da experiência de página que os sistemas de ranking buscam premiar. `G/appearance/core-web-vitals`
- Guia de IA do Google (2026-05-15): páginas precisam estar indexadas e elegíveis a snippet; sem requisito extra. `G/fundamentals/ai-optimization-guide`

## Next.js 16 (docs com `lastUpdated` entre 2026-03 e 2026-11)
- `generateMetadata` (atualizada 2026-11-18): `metadataBase` permite caminhos relativos em canonical e Open Graph; relativo sem `metadataBase` quebra o build; `openGraph` e `robots` de um segmento substituem o do pai por inteiro (merge raso); `alternates.canonical` e `alternates.languages` geram `<link rel="canonical">` e `<link rel="alternate" hreflang>`; `generateMetadata` que lê `cookies()` ou `headers()` vai a request time e a metadata pode ser transmitida em streaming (o Googlebot a interpreta; bots só-HTML esperam). `N/api-reference/functions/generate-metadata`
- `sitemap.ts` (2026-08-18): retorna `MetadataRoute.Sitemap` com `url`, `lastModified`, `changeFrequency`, `priority`, `alternates.languages` (gera `xhtml:link` hreflang), `images`, `videos`; `generateSitemaps` divide em vários. `N/api-reference/file-conventions/metadata/sitemap`
- `robots.ts` (2026-05-01): `rules` (`userAgent`, `allow`, `disallow`, `crawlDelay`, `other`), `sitemap`, `host`; é Route Handler em cache salvo uso de API de request. `N/api-reference/file-conventions/metadata/robots`
- JSON-LD (2026-03-02): `<script type="application/ld+json">` no layout ou na página, com `<` trocado por `<`; use `<script>` nativo, não `next/script`. `N/guides/json-ld`

## Não verificado
- Se o Next inlina `NEXT_PUBLIC_*` ausente no build ou lê do ambiente em runtime (a doc de variáveis de ambiente não foi lida).
- Rastreio real do site em produção (não foi chamado); relatórios do Search Console e do Bing Webmaster Tools são passos do dono.
