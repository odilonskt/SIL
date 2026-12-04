# Multi-idioma e hreflang (lido em 2026-11-30)

`G` = https://developers.google.com/search/docs/specialty/international . As páginas não mostram data de atualização.

## O ponto crítico: uma URL, vários idiomas
- O Google "recomenda usar URLs diferentes para cada versão de idioma" e desaconselha depender de "cookies ou configurações do navegador" para ajustar o idioma. Com troca dinâmica, "o Google pode não achar e rastrear todas as variações". Evite redirecionar por idioma; ofereça links visíveis para o visitante escolher. `G/managing-multi-regional-sites`
- Não use análise de IP para adaptar o conteúdo (não é confiável). O rastreador manda requisições sem `Accept-Language` e o Googlebot costuma sair dos EUA; o Google não varia a origem do rastreio para achar variações, então sinalize as versões com hreflang, ccTLD ou links. Mesma página.
- Páginas que mudam por país ou idioma ("locale-adaptive") podem não ser rastreadas, indexadas e ranqueadas por inteiro; a recomendação é configuração com URLs separadas e `rel="alternate"` hreflang. `G/locale-adaptive-pages`
- Googlebot também rastreia de IPs fora dos EUA. Regra do Google: trate o Googlebot de um país como qualquer visitante daquele país. A página não trata de redirecionar por país; trata de permitir ou bloquear acesso. Regras de robots.txt e robots meta devem ser iguais em todas as versões. Mesma página.
- O mesmo user agent é usado em todas as configurações de rastreio. Mesma página.
- Resumo para o SIL: mostrar a um robô algo diferente do que um visitante do mesmo lugar veria é cloaking (`G/essentials/spam-policies`, "presenting different content to users and search engines").

## Estrutura de URL (tabela da página)
- Subdiretório `example.com/de/`: simples e barato; um só servidor. Subdomínio: permite servidores diferentes. ccTLD: geotargeting claro, caro, um país. Parâmetro `?loc=de`: não recomendado. `G/managing-multi-regional-sites`

## hreflang
- Três métodos equivalentes: `<link rel="alternate" hreflang>` no `<head>`, cabeçalho HTTP `Link`, ou `<xhtml:link>` no sitemap; usar mais de um só dá manutenção. `G/localized-versions`
- Reciprocidade: "se duas páginas não apontam uma para a outra, as tags serão ignoradas". Cada versão lista todas, inclusive a si mesma. URL completa com protocolo; relativa não vale. Mesma página.
- Código: idioma ISO 639-1, região opcional ISO 3166-1 alfa-2 (`pt-BR`, `en-GB`); região sozinha não vale; script ISO 15924 (`zh-Hant`). `x-default` serve a quem não casa com nenhum idioma (seletor ou home que redireciona). Mesma página.
- Canonical de cada versão na própria língua. `G/crawling-indexing/consolidate-duplicate-urls`

## No Next.js 16
- `alternates.languages` no metadata e `alternates.languages` em cada item do `sitemap.ts` (v14.2+) geram o hreflang. `https://nextjs.org/docs/app/api-reference/functions/generate-metadata`, `https://nextjs.org/docs/app/api-reference/file-conventions/metadata/sitemap`
- next-intl (docs sem versão explícita; seletor v3/v4): `localePrefix` `always` (padrão) ou `as-needed` põe o idioma na URL; `alternateLinks` liga por padrão e envia o cabeçalho `Link` com hreflang e `x-default`; com `localePrefix: 'never'` as alternates ficam desligadas "porque as URLs podem não ser únicas por idioma". Ordem de detecção: prefixo da URL, cookie, `Accept-Language`, `defaultLocale`; `localeDetection: false` deixa só a URL decidir. `https://next-intl.dev/docs/routing/configuration`, `https://next-intl.dev/docs/routing/middleware`
- O SIL hoje usa o modo sem prefixo (`i18n/request.ts`); mudar para URLs por idioma altera roteamento e `proxy.ts`: decisão do dono (ver agente `seo`).

## Caminho recomendado para o SIL (decisão do dono, nada implementado)
1. URL por idioma (`/pt`, `/en`, ...), `pt` primeiro (mercado BR), `x-default` na raiz ou no seletor.
2. hreflang recíproco, preferindo o sitemap (um só lugar) ou `alternates.languages`; sitemap com `alternates` por URL.
3. Canonical de cada versão na própria URL; `<html lang>` já segue o idioma.
4. Se a raiz `/` redirecionar por idioma, o rastreador deve receber a mesma regra do visitante, e o seletor de idioma deve ser link visível.
5. Não traduzir por máquina em massa sem revisão (conteúdo em escala); idioma sem tradução boa não ganha URL. `G/essentials/spam-policies`

## Não verificado
- Como o Bing usa hreflang: a página oficial não foi lida; só um título de 2020 ("hreflang é sinal fraco") em fonte secundária, sem conferir.
- Se o Googlebot guarda cookies entre requisições (a doc lida não diz).
- Qualquer efeito de ranking por país: o Google não promete.
