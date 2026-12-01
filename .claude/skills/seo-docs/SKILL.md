---
name: seo-docs
description: Fatos da documentação oficial (Google Search Central, Bing, Open Graph, Schema.org, Next.js 16, páginas dos rastreadores de IA, LGPD/ANPD) sobre indexação, robots, sitemap, canonical, hreflang e multi-idioma, dados estruturados (JSON-LD), Core Web Vitals, buscadores de IA e SEO no Brasil. Usar ao mexer em metadata, robots.ts, sitemap.ts, JSON-LD, idioma por URL, texto de páginas públicas ou ao decidir o que o SEO não deve fazer. Não promete posição; leitura em 2026-11-30.
---

# seo-docs (só da doc oficial, lida em 2026-11-30)

Sigla: `G` = https://developers.google.com/search/docs . Leia só a referência da tarefa. Cada arquivo traz URL e "Não verificado".
Nenhum código garante aparecer ou subir na busca: o que se controla é elegibilidade (rastreável, indexável, idioma e canonical
certos, dados estruturados verdadeiros, páginas rápidas, texto honesto). `G/fundamentals/seo-starter-guide`.

| Tarefa | Referência |
|---|---|
| robots, sitemap, canonical, noindex, JavaScript, Core Web Vitals, metadata/sitemap.ts/robots.ts do Next 16, URL base | references/tecnico-indexacao.md |
| Idioma por URL, hreflang, x-default, redirecionar por país ou idioma, rastreador | references/multi-idioma-hreflang.md |
| JSON-LD, Organization, WebSite, SoftwareApplication, Article, BreadcrumbList, FAQPage, Open Graph | references/dados-estruturados.md |
| Google-Extended, GPTBot, PerplexityBot, ClaudeBot, Applebot, Bing, busca de IA, Brasil, LGPD e cookies | references/buscadores-ia-e-brasil.md |

## 10 armadilhas

1. Uma URL com vários idiomas escolhidos por cookie, IP ou `Accept-Language`: o Google "pode não achar nem rastrear todas as variações". Use uma URL por idioma. `G/specialty/international/managing-multi-regional-sites`
2. O Googlebot vem em geral dos EUA e não manda `Accept-Language`; ele não varia a origem para achar variações. Anuncie as versões por hreflang ou links. `G/specialty/international/locale-adaptive-pages`
3. hreflang sem retorno é ignorado: cada versão lista todas e a si mesma, com URL completa (`https://...`). `x-default` é a reserva. `G/specialty/international/localized-versions`
4. Redirecionar por país ou idioma: trate o rastreador como o visitante daquele lugar, nunca de outro jeito (isso é cloaking); prefira link visível para trocar de versão. `G/specialty/international/locale-adaptive-pages` e `G/essentials/spam-policies`
5. `Disallow` no robots.txt não tira a página do Google, e com `noindex` junto o rastreador nunca lê o `noindex`. Para sair da busca, deixe rastrear e use `noindex`. `G/crawling-indexing/block-indexing`
6. Sitemap: `priority` e `changefreq` são ignorados; `lastmod` só vale se for sempre exato; URL absoluta. `G/crawling-indexing/sitemaps/build-sitemap`
7. Canonical e sitemap com `localhost`: o Next só monta URL absoluta se `metadataBase` for real, e `NEXT_PUBLIC_APP_URL` é lida no build. `G/crawling-indexing/consolidate-duplicate-urls`, `https://nextjs.org/docs/app/api-reference/functions/generate-metadata`
8. JSON-LD só descreve o que o visitante vê; avaliação ou nota inventada é violação. FAQPage não gera mais destaque no Google desde 2026-05-07; `SoftwareApplication` exige `aggregateRating` ou `review`, então sem avaliação real não marque. `G/appearance/structured-data/sd-policies`, `G/appearance/structured-data/faqpage`, `G/appearance/structured-data/software-app`
9. Cada rastreador de IA tem token próprio: bloquear `GPTBot` (treino) não tira o site do ChatGPT (busca é `OAI-SearchBot`); `Google-Extended` não afeta a Busca; `Applebot-Extended` não rastreia; `Perplexity-User` e `ChatGPT-User` podem ignorar o robots. Não precisa de `llms.txt` nem de marcação especial para o Google. `https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers`, `https://developers.openai.com/api/docs/bots`, `https://developers.google.com/search/docs/fundamentals/ai-optimization-guide`
10. O que o SEO não faz: texto copiado de concorrente (conteúdo raspado), páginas de entrada geradas em massa (doorway, conteúdo em escala), cloaking, texto escondido, keyword stuffing, avaliações falsas, links comprados. Cada alegação deve ser verdadeira ou marcada "Exemplo" (CLAUDE.md raiz). `G/essentials/spam-policies`

## No SIL (conferido em `packages/frontend`, 2026-11-30)
- `lib/seo.ts` é a fonte: `getSiteUrl()` cai em `http://localhost:3000` sem `NEXT_PUBLIC_APP_URL`; 8 rotas em `PUBLIC_STATIC_PATHS`; 27 prefixos em `NOINDEX_PREFIXES`; `OG_LOCALES` com 7 idiomas (pt, en, es, zh, ja, ko, ar). O comentário cita "Workers Builds" (Cloudflare foi descartado): desatualizado.
- **Produção pode sair com `localhost`.** `NEXT_PUBLIC_APP_URL` aparece só em `.env.example` (linhas 7 e 194), `docs/DEPLOY.md:41` e testes. Não está no `Dockerfile` (só `NEXT_PUBLIC_API_URL` e `NEXT_PUBLIC_ENV`), nem em `deploy.yml` (só `--build-arg NEXT_PUBLIC_API_URL`), nem em `docker-compose.prod.yml`, `staging.yml`, `frontend.yml`. `scripts/deploy-frontend.sh` valida só a URL da API. Se a task definition do ECS (fora do repo) não trouxer a variável, canonical, sitemap, robots e Open Graph apontam para localhost.
- Um idioma por URL: o idioma vem do cookie `NEXT_LOCALE`, depois `Accept-Language` (primeira tag), depois `pt` (`i18n/request.ts`). O `proxy.ts` grava o cookie por país do IP só com `TRUST_PROXY_HEADERS=true`. Um rastreador sem cookie e sem `Accept-Language` recebe `pt`; com IP dos EUA e proxy confiável pode receber `en` (inferência do código). Os outros 5 idiomas não têm URL própria, logo não são indexáveis.
- **Sem hreflang.** Nenhum `alternates.languages` no código, nem no sitemap (`sitemap.ts` não usa `alternates`). Só `canonical`, e só em `/`, `/precos`, `/blog`, `/blog/[slug]`, `/docs/...`. `/help`, `/status`, `/privacy`, `/terms` não têm canonical. `<html lang>` e `dir` seguem o idioma resolvido.
- **JSON-LD existe, só na home** (`components/home/home-json-ld.tsx`: Organization, WebSite, FAQPage; escapa `<`; tem teste). Faltam: `SoftwareApplication`, `BlogPosting` e `BreadcrumbList` nos posts (o breadcrumb visual existe), `logo` e `sameAs` na Organization. O texto do JSON-LD também varia com o idioma resolvido.
- `robots.ts` bloqueia `/api/` e os 27 prefixos, e `next.config.ts` manda `X-Robots-Tag: noindex, nofollow` nos mesmos: o rastreador nunca lê esse cabeçalho (armadilha 5; a intenção é só não indexar). Emite `host`, que não consta nos campos que o Google documenta. `/verify-email` usa `robots: { index: false }` e fica fora da lista.
- `sitemap.ts` emite `changeFrequency` e `priority` (o Google ignora); `lastModified` só nos posts; docs sem data.
- Metadata: `metadataBase`, título e descrição por idioma (namespace `Seo`), Open Graph com `locale`, `twitter` card `summary`. Sem `og:url`, sem `og:image` (não há `opengraph-image`); só `icon.svg` e `apple-icon.png`.
- Blog, docs, `/help`, `/privacy` e `/terms` têm texto fixo em português.

## Não verificado
- `WebFetch` devolve resumo de modelo, não o HTML; fatos críticos foram conferidos por mais de uma página quando possível.
- Bing Webmaster Guidelines: a página oficial carrega por JavaScript e não pôde ser lida; só fonte secundária (Search Engine Journal, 2026-02-27).
- Conteúdo do guia de cookies da ANPD (o PDF não veio em texto); só título e datas do arquivo.
- Se a task definition do ECS define `NEXT_PUBLIC_APP_URL`; se `TRUST_PROXY_HEADERS` é `true` em produção; se o Next lê essa variável em runtime quando ela falta no build.
- Se o Google ainda mostra FAQ após 2026-06 (só a nota de 2026-05-08 e a remoção da doc em 2026-06-15 foram lidas); como o Bing trata FAQPage e hreflang.
