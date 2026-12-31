# SEO

Estado da fundação técnica (Camada 1), linha de base e o que ainda falta. Fonte das listas de páginas: `packages/frontend/src/lib/seo.ts`.

## O que existe

- Páginas públicas renderizadas no servidor, com `canonical`, um `h1`, `robots.txt` e `sitemap.xml`.
- Áreas logadas fora do índice (`robots.txt` e `X-Robots-Tag`). Nenhum rastreador de IA é bloqueado.
- JSON-LD: `Organization`, `WebSite`, `FAQPage` e `SoftwareApplication` na home; `BreadcrumbList` e `BlogPosting` nos posts.
- Regra: o JSON-LD só afirma o que a página mostra.

## Linha de base (2026-12-31)

Laboratório, celular de 390 px, contra a produção, antes das mudanças desta camada. Não substitui dados de usuários
reais (CrUX ou Search Console) e não mede INP.

| Página | LCP na 1ª carga | LCP nas cargas seguintes | CLS |
| --- | --- | --- | --- |
| `/` | 3,0 s (uma carga sem LCP registrado) | 0,5 s | 0 |
| `/precos` | 1,4 s | 0,3 s | 0 |
| `/blog` | 3,1 s | 0,2 a 0,8 s | 0 |
| `/docs` | 2,7 s | 0,3 s | 0 |

A meta é LCP < 2,5 s. Só a primeira carga (sem cache) passa dela; vale medir de novo com mais amostras.

## Falta, e precisa de decisão ou de acesso

| Item | Por que não foi feito |
| --- | --- |
| URL por idioma, `hreflang` e sitemap por idioma | O idioma vem de cookie: buscadores veem só o português. Mudar isso muda todas as URLs públicas. |
| Preços no HTML do servidor e `offers` no `SoftwareApplication` | Os planos são lidos pelo navegador; buscadores não os veem. |
| `sameAs` e logo na `Organization`, Wikidata | Não há perfis oficiais informados; nada é inventado. |
| Google Search Console | Exige a conta do dono. |
| Comparativos e conteúdo de categoria | Camada 2. |

## Checklist de privacidade (a cada PR de SEO, GEO ou medição)

- [ ] URL, `slug` e metadados sem dado pessoal.
- [ ] Script de terceiro só com finalidade descrita, consentimento quando exigido e domínio na CSP.
- [ ] Evento novo registrado em `docs/GOOGLE_ANALYTICS.md`, sem parâmetro que identifique a pessoa.
- [ ] Dado pessoal novo ou base legal nova: `docs/business-rules/SECURITY_AND_COMPLIANCE.md` e política de privacidade atualizados.
- [ ] Depoimento, caso ou print: com consentimento registrado, ou não entra.
