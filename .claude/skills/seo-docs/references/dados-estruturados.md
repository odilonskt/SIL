# Dados estruturados e Open Graph (lido em 2026-11-30)

`G` = https://developers.google.com/search/docs/appearance/structured-data . As páginas do Google não mostram data de atualização.

## Regras gerais (`G/sd-policies`)
- Formatos: JSON-LD (recomendado), Microdata, RDFa. Teste com Rich Results Test e inspeção de URL.
- Marque só o que o visitante vê; não marque conteúdo irrelevante ou enganoso (avaliação falsa); não use para fingir identidade, vínculo ou propósito.
- Inclua as propriedades obrigatórias; a marcação vai na página que descreve; igual nas páginas duplicadas; tipos mais específicos.
- Violação pode gerar ação manual (a página perde elegibilidade a destaque, sem afetar ranking). Marcação válida não garante destaque.

## Tipos que o SIL usa ou usaria
- Organization (`G/organization`): sem propriedade obrigatória; na home ou numa página "Sobre"; úteis `name`, `alternateName`, `url`, `logo` (mínimo 112x112 px, rastreável), `sameAs`, contato. Use o subtipo mais específico.
- WebSite / nome do site (`https://developers.google.com/search/docs/appearance/site-names`): `name` e `url` obrigatórios, `alternateName` opcional, só na home (raiz do domínio ou subdomínio, não subdiretório); a home precisa ser rastreável.
- SoftwareApplication (`G/software-app`): obrigatórios `name`, `offers.price` (0 para grátis; com preço, `priceCurrency`) e um entre `aggregateRating` ou `review`; recomendados `applicationCategory`, `operatingSystem`. O SIL não tem avaliação real: não marque até ter (a doc manda ver as regras de review snippet, que não foram lidas).
- Article / BlogPosting (`G/article`): nenhuma obrigatória; recomendadas `headline`, `image`, `datePublished` e `dateModified` (ISO 8601 com fuso), `author` (Person ou Organization, um campo por autor, só o nome em `author.name`).
- BreadcrumbList (`G/breadcrumb`): `itemListElement` com `ListItem` (`position`, `name`, `item`); o último item pode omitir `item`; reflita o caminho típico do usuário, não a estrutura da URL.
- FAQPage (`G/faqpage`): o resultado em destaque de FAQ "não aparece mais na Busca do Google a partir de 2026-05-07" (aviso de 2026-05-08); a documentação foi removida em 2026-06-15. O JSON-LD existente não prejudica, mas não rende destaque no Google. Se mantiver, as perguntas e respostas devem estar visíveis na página.
- Para busca de IA do Google: nenhum schema especial é necessário; estruturados ajudam em elegibilidade a destaque. `https://developers.google.com/search/docs/fundamentals/ai-optimization-guide`
- Schema.org (v30.1, 2026-09-16): vocabulário comum a Google, Microsoft, Yandex; valide em https://validator.schema.org (o Rich Results Test não suporta nome do site). `https://schema.org/docs/gs.html`

## Open Graph (`https://ogp.me/`)
- Obrigatórias: `og:title`, `og:type`, `og:image`, `og:url` (a URL canônica). Opcionais: `og:description`, `og:site_name`, `og:locale` (formato `idioma_TERRITÓRIO`, padrão `en_US`), `og:locale:alternate`. Tipos: `website` (padrão) e `article` (`article:published_time`, `article:author`).
- No Next: `openGraph.url` e `openGraph.images` (URL absoluta); arquivo `opengraph-image` gera a tag sozinho; `openGraph` de um segmento substitui o do pai por inteiro. `https://nextjs.org/docs/app/api-reference/functions/generate-metadata`

## JSON-LD no Next.js
- `<script type="application/ld+json">` com `JSON.stringify(...).replace(/</g, '\\u003c')`; `schema-dts` opcional para tipar. `https://nextjs.org/docs/app/guides/json-ld`

## Não verificado
- Regras de review snippet (`aggregateRating`) e do tipo Product; a página de nomes de site foi lida; `G/website-name` deu 404.
- Se o acordeão fechado do FAQ da home conta como "visível" para o Google (a doc lida do FAQPage foi removida).
- Valores atuais de logo e sameAs da marca (não há URL de perfil no código).
