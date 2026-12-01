# Buscadores de IA, Bing, Brasil e LGPD (lido em 2026-11-30)

## Rastreadores (o que o robots.txt controla, na página oficial de cada um)
| Rastreador | Para que serve | robots.txt | Fonte |
|---|---|---|---|
| Google-Extended | token de produto (sem user agent próprio); treino de futuras gerações do Gemini e "grounding" | Controla esse uso. Não afeta inclusão nem ranking na Busca. O Google planeja suportar o sinal AIPREF no início de 2027 | https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers |
| Googlebot | Busca e recursos de IA da Busca | Governa o rastreio para a Busca; limite o trecho com `nosnippet`, `data-nosnippet`, `max-snippet`, `noindex` | https://developers.google.com/search/docs/appearance/ai-features |
| OAI-SearchBot | busca do ChatGPT | Controla aparecer nas respostas de busca (pode ainda aparecer como link). Mudança leva cerca de 24 h | https://developers.openai.com/api/docs/bots |
| GPTBot | treino de modelos da OpenAI | Bloquear indica que o conteúdo não deve ser usado em treino | mesma página |
| ChatGPT-User | ação iniciada pelo usuário | Regras do robots.txt podem não valer; não decide aparecer na busca | mesma página |
| PerplexityBot | links nos resultados do Perplexity; não é para treino | Permitir para aparecer; mudança leva até 24 h | https://docs.perplexity.ai/guides/bots |
| Perplexity-User | busca de página pedida pelo usuário | Em geral ignora o robots.txt | mesma página |
| ClaudeBot | coleta que pode entrar em treino | Respeita robots.txt, inclusive `Crawl-delay`; `Disallow: /` exclui de datasets futuros | https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler |
| Claude-User, Claude-SearchBot | acesso a pedido do usuário; relevância de busca | Desligar pode reduzir visibilidade | mesma página |
| Applebot | busca do Spotlight, Siri e Safari; pode ajudar a treinar modelos da Apple | Segue regras de Applebot, ou as de Googlebot se não houver; não segue `crawl-delay` | https://support.apple.com/en-us/119829 |
| Applebot-Extended | só controla o uso para treino; não rastreia | Bloquear não remove da busca | mesma página |
- Não bloqueie IP: a Anthropic diz que isso impede ler o robots.txt. Mesma página do Claude.
- Hoje o SIL tem um único grupo `User-agent: *` que libera tudo fora das áreas privadas: nenhum rastreador de IA é bloqueado nem tratado à parte (`src/app/robots.ts`). Política de treino versus busca é decisão do dono.

## Busca de IA do Google
- "Optimizing your website for generative AI features on Google Search" (post de 2026-05-15): precisa estar indexado e elegível a snippet; sem arquivos, markup ou schema especiais; `llms.txt` é ignorado pela Busca; "chunking" e reescrever para IA não são necessários; conteúdo em escala viola a política de spam; meça no relatório de desempenho de IA do Search Console. https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
- Post "succeeding in AI search" (2025-05-21, John Mueller): conteúdo único e útil, boa experiência de página, não bloquear o Googlebot, controles de prévia com critério, estruturados batendo com o visível. https://developers.google.com/search/blog/2025/05/succeeding-in-ai-search

## Bing (e Copilot)
- A página oficial https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a não carregou (JavaScript). Pela fonte secundária (Search Engine Journal, 2026-02-27, https://www.searchenginejournal.com/bing-adds-geo-to-official-guidelines-expands-ai-abuse-definitions/), as diretrizes passaram a cobrir Copilot e "grounding", explicam como `NOARCHIVE`, `NOCACHE`, `NOSNIPPET` e `DATA-NOSNIPPET` afetam respostas de IA, tratam "Generative Engine Optimization" sem garantia de citação, e listam keyword stuffing, manipulação de IA e conteúdo em escala sem revisão como abuso. Marque como secundária.
- Passo do dono: verificar o site e enviar o sitemap no Bing Webmaster Tools.

## Brasil
- Idioma-alvo `pt-BR`: hoje `<html lang="pt">`, `og:locale` `pt_BR` (ok). O hreflang correto é `pt-BR` (ISO 639-1 + ISO 3166-1), ver multi-idioma-hreflang.md.
- Buscas no Brasil usam a mesma Busca do Google; geotargeting por ccTLD só com domínio próprio (`.com.br`); com `.com` e subdiretório, vale hreflang e conteúdo local. `https://developers.google.com/search/docs/specialty/international/managing-multi-regional-sites`
- Texto do SIL: nada de promessa de venda ou comissão; alegação verdadeira ou "Exemplo" (CLAUDE.md raiz).

## LGPD, cookies e analytics (informação, sem parecer jurídico)
- Lei 13.709/2018 (LGPD), https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm : art. 5, XII define consentimento ("livre, informada e inequívoca"); art. 7, I (consentimento) e IX (legítimo interesse) são bases legais; art. 8 exige consentimento por escrito ou meio que demonstre a vontade; art. 9 garante acesso facilitado às informações do tratamento.
- ANPD, "Guia Orientativo: Cookies e Proteção de Dados Pessoais", https://www.gov.br/anpd/pt-br/documentos-e-publicacoes/guia-orientativo-cookies-e-protecao-de-dados-pessoais.pdf : criado em 2022-10-18, modificado em 2025-01-23 (metadados do arquivo). Pela busca (fonte secundária, resumo): classifica cookies por finalidade (analíticos, funcionalidade, publicidade), diz que o uso de cookies precisa de uma base legal da LGPD e traz uma seção sobre banners.
- Para o SEO: qualquer analytics ou tag nova passa pelo agente `privacidade` antes. O cookie `NEXT_LOCALE` e o palpite por IP do `proxy.ts` são tratamento a descrever na política de privacidade.

## Não verificado
- Texto do guia da ANPD (o PDF não veio em texto): classificação, base legal por tipo de cookie e regras de banner ficaram só como resumo secundário.
- Diretrizes do Bing na fonte primária; hreflang e FAQPage no Bing.
- Lista atual de IPs e user agents dos rastreadores (mudam; use os JSON publicados por cada empresa).
- Se algum rastreador de IA obedece a `X-Robots-Tag`; se o Google-Extended mudou depois de 2026-11-30.
