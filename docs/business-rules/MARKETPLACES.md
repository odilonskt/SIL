# Marketplaces e catálogo (BR-MKT)

Como o SIL fala com cada loja (providers), o ID de afiliado do usuário por loja e o catálogo de produtos e
categorias. A geração do link em si está em [AFFILIATE_LINKS.md](AFFILIATE_LINKS.md). Contrato do registry:
`openspec/specs/marketplace-provider-registry/spec.md`.

Código: `modules/marketplace/` (`marketplace-provider.registry.ts`, `providers/*`, `awin/awin-link-builder.service.ts`,
`marketplace-tags.service.ts`, `marketplace-preview.controller.ts`), `modules/products/`, `modules/categories/`.
Modelos: `Product`, `Category`, `ProductViewLog`, `MarketplaceTag`, enum `Marketplace`
(`prisma/schema.prisma:86-157,594-604,700-743`).

## Como cada loja gera o link (verificado no código)

"API oficial" = chamada a um endpoint de afiliados da própria rede. "Parâmetro" = o SIL só acrescenta o ID de
afiliado na URL, o que é o mecanismo oficial documentado por esses programas, mas não passa por API.

| Loja | Mecanismo | Quem recebe a comissão | Allowlist de host | Evidência |
|---|---|---|---|---|
| Amazon | Parâmetro `?tag=` | Usuário (tag dele) | Sim, 11 domínios | `providers/amazon.provider.ts:18-19,34,58` |
| Mercado Livre | Parâmetro `?matt_word=` | Usuário | Sim | `providers/mercado-livre.provider.ts:28,43,103` |
| AliExpress | API oficial `aliexpress.affiliate.link.generate` (app da plataforma + `tracking_id` do usuário) | Usuário | Sim | `providers/aliexpress.provider.ts:52,66-72,127-133` |
| JD.com | API JD Union (app da plataforma + `unionId` do usuário) | Usuário | Sim | `providers/jd-union.provider.ts:48,65-70` |
| **Shopee** | API oficial GraphQL `generateShortLink` com **só** a credencial da plataforma; a tag do usuário é ignorada | **Conta da plataforma** | Sim | `providers/shopee.provider.ts:40,48-53` |
| **Rakuten** | URL `hb.afl.rakuten.co.jp` com `RAKUTEN_AFFILIATE_ID` do ambiente; tag do usuário ignorada | **Conta da plataforma** | Sim | `providers/rakuten.provider.ts:30,38-48` |
| eBay, Etsy | Geração sempre recusa com 400 "não disponível"; só a prévia usa API oficial | — | Sim | `providers/ebay.provider.ts:46-53`; `providers/etsy.provider.ts:36-44` |
| 32 lojas Awin (Magazine Luiza … HP) | API oficial Awin Link Builder `POST /publishers/{id}/linkbuilder/generate` com JSON do usuário (`apiToken`, `publisherId`, `advertiserId`) | Usuário | Sim, `hostPattern` por loja | `awin/awin-link-builder.service.ts:44-102`; ex.: `providers/adidas.provider.ts:15,27` |
| Awin (outras) | Mesma API Awin | Usuário | **Não**: aceita qualquer URL | `providers/awin-generic.provider.ts:28` |
| TikTok Shop, Lazada | Sem provider: 501 | — | — | `marketplace-provider.registry.ts:76-81` |

Temu não existe no enum nem em providers (change `adicionar-temu-awin` não implementada).

## Regras

| ID | Nome | Status | Prior. | Regra / comportamento | Evidência | Testes |
|---|---|---|---|---|---|---|
| BR-MKT-001 | Só integração oficial por loja | parcial | P0 | Cada loja passa por um provider registrado; nunca scraping. Prévia só chama hosts fixos oficiais com ID extraído por regex (sem SSRF). Lacuna: Shopee e Rakuten creditam a conta da plataforma (BR-MKT-002) | `marketplace-provider.registry.ts:52-81`; `providers/mercado-livre.provider.ts:59,110` | `marketplace-provider.registry.spec.ts:32-71` |
| BR-MKT-002 | Comissão é do usuário que gerou o link | contraditória | P0 | Shopee e Rakuten geram link com a credencial da plataforma, mas ainda exigem que o usuário cadastre uma tag (que é ignorada). Comissão desses links vai para a plataforma. **Candidata a OpenSpec** | `providers/shopee.provider.ts:48-53`; `providers/rakuten.provider.ts:41-48`; `affiliate-links/affiliate-links.service.ts:44-50` | sem teste |
| BR-MKT-003 | Registry válido no boot | implementada | P2 | Boot falha se provider não declara loja ou se duas reivindicam a mesma; loja sem provider = 501 | `marketplace-provider.registry.ts:52-81` | `marketplace-provider.registry.spec.ts:32,39,48,55,71` |
| BR-MKT-004 | Um ID de afiliado por usuário e loja | implementada | P1 | Upsert por `@@unique([userId, marketplace])`; tag criptografada em repouso e nunca devolvida (só id, loja, data) | `marketplace-tags.service.ts:6-47`; `prisma/schema.prisma:603` | sem teste |
| BR-MKT-005 | Validação do ID de afiliado | parcial | P2 | Só enum + string não vazia; o JSON da Awin só é validado ao gerar o link (#196) | `dto/set-marketplace-tag.dto.ts:5-10`; `awin/awin-link-builder.service.ts:91-102` | sem teste |
| BR-MKT-006 | Prévia de produto por URL | implementada | P1 | `POST /marketplace/preview` (PR #375, #79, #209): exige JWT, **plano com direito** (`Plan.maxMarketplacePreviewsPerMonth` > 0, senão 403), **cota mensal** por plano (429; só chamadas externas gastam cota) e **limite por minuto** por usuário (`MARKETPLACE_PREVIEW_MAX_PER_MINUTE`, também conta acertos de cache), além do `@Throttle` por IP. Cache de 5 min por loja+URL (não chama o provider nem gasta cota). Cota gasta só quando houve chamada externa (sucesso, erro de rede/timeout/5xx ou 4xx após a chamada, como "Produto não encontrado na API"); URL inválida, host de outra loja, ID ausente e 501 não gastam. 501 (Amazon e lojas Awin, sem consulta de produto) e 4xx passam com a mensagem do provider; timeout, rede e 5xx viram 503 genérico, sem corpo do provedor. Risco aceito: a cota é lida antes e gravada depois da chamada ao provider, então requisições simultâneas podem exceder o teto pela latência do provider (mesmo padrão de `assertCanGenerateAi`) | `marketplace-preview.service.ts`; `plan-access.service.ts` (`assertCanPreviewMarketplace`); `shared/http/outbound-call-tracker.ts` | `marketplace-preview.service.spec.ts`; `plan-access.service.spec.ts` |
| BR-MKT-007 | Timeout em chamadas externas | ausente | P1 | Nenhum `fetch` de marketplace ou Awin tem timeout (#59) | `modules/marketplace/` (sem `AbortSignal`) | sem teste |
| BR-MKT-008 | Catálogo compartilhado e curado | implementada | P1 | `Product` não tem `userId`. Criar, editar, excluir, aprovar, rejeitar e arquivar: só ADMIN (papel lido do banco). Criado por ADMIN já nasce `APPROVED` | `products/products.service.ts:46,54,215,232,351-360`; `products/products.controller.ts:94-113` | `products.service.spec.ts:63,76,89` |
| BR-MKT-009 | Sugestão de produto pelo usuário | implementada | P2 | Qualquer usuário sugere; produto nasce `PENDING` com `suggestedByUserId` e `AuditLog`; aprovar/rejeitar notifica quem sugeriu. Sem teto de sugestões por usuário (#81) | `products/products.service.ts:79-99,239-281` | `products.service.spec.ts:273-317,335` |
| BR-MKT-010 | Só produto aprovado é visível | implementada | P1 | `GET /products[/:id]` (público) e API pública só mostram `APPROVED`; outro status = 404. `limit` 1-50, `page` ≥ 1 | `products/products.service.ts:104,175`; `dto/find-products-query.dto.ts:5-16` | `products.service.spec.ts:98-110`; `products.controller.spec.ts:89-107` |
| BR-MKT-011 | Visualização contada uma vez por IP | implementada | P3 | Uma visualização por (produto, sha256(IP)) a cada 1800 s; Redis fora do ar = sem dedupe | `products/products.service.ts:35,180-191` | `products.service.spec.ts:130-176` |
| BR-MKT-012 | Preço e preço original | parcial | P2 | `Float?`; DTO só exige positivo. Não valida `originalPrice ≥ price` (afeta "de/por" em CONTENT) e `Float` não é exato (#225) | `prisma/schema.prisma:92-93`; `dto/create-product.dto.ts:16-22` | sem teste |
| BR-MKT-013 | Excluir produto | parcial | P2 | Visualização, feedback e produto de campanha usam `Restrict`: excluir produto visto vira **500** (#85). Link de afiliado fica com `productId = null` | `prisma/schema.prisma:128,154,588` | sem teste |
| BR-MKT-014 | Categorias | implementada | P3 | Escrita só ADMIN, leitura pública; nome único na criação; exclusão bloqueada com produtos ligados. Atualização não checa nome duplicado (P2002 → 500) | `categories/categories.controller.ts:14-45`; `categories/categories.service.ts:17-24,52-59,71-73` | `categories.controller.spec.ts:36,45`; `categories.service.spec.ts:39,71,81` |
| BR-MKT-015 | Novas lojas só por API oficial | ausente (planejada) | P3 | Temu (`adicionar-temu-awin`), Hotmart/Shein (#183) e contract tests (`add-marketplace-provider-contract-tests`) não implementados | — | — |

## Inconsistências

- `openspec/specs/marketplace-provider-registry` fala em "não implementado" (501) para loja sem suporte; eBay e Etsy
  estão registrados e respondem 400.
- `CLAUDE.md` diz "links por integração oficial" e o doc anterior "dono dos dados"; Shopee e Rakuten pagam a
  plataforma (BR-MKT-002).
- `coupons.service.spec.ts:72` trata Shopee como sem `acceptsTargetUrl`, mas `shopee.provider.ts:42` implementa
  (provável mock; conferir).

## Riscos de negócio

1. **Comissão desviada** (BR-MKT-002): o afiliado acredita que o link de Shopee/Rakuten é dele. Risco jurídico e de
   confiança.
2. ~~Custo e bloqueio de credenciais da plataforma pela prévia sem cota~~ (BR-MKT-006): mitigado com plano, cota e limite por minuto no PR #375; resta a corrida aceita da cota.
3. Requisição pendurada sem timeout (BR-MKT-007) segura worker e conexão.

## Dúvidas para decisão humana

- Shopee e Rakuten creditando a conta da plataforma é intencional? Se não, desligar até existir credencial por
  usuário.
- Esconder eBay e Etsy da geração de link enquanto respondem 400?
- O catálogo continua só curado pelo ADMIN, sem produto próprio do usuário (#186)?
- Prévia de produto entra na cota do plano? Qual cota?
