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
| AliExpress | API oficial `aliexpress.affiliate.link.generate`, assinada com o `appKey`/`appSecret` do próprio usuário (`tracking_id` opcional, padrão `default`) | Usuário | Sim | `providers/aliexpress.provider.ts` |
| JD.com | API JD Union (app da plataforma + `unionId` do usuário) | Usuário | Sim | `providers/jd-union.provider.ts:48,65-70` |
| Shopee | API oficial GraphQL `generateShortLink` com `appId`/`secret` do próprio usuário | Usuário | Sim | `providers/shopee.provider.ts` |
| Rakuten | URL `hb.afl.rakuten.co.jp` com o `affiliateId` do usuário; prévia com o `applicationId` dele | Usuário | Sim | `providers/rakuten.provider.ts` |
| eBay, Etsy | Geração sempre recusa com 400 "não disponível"; só a prévia usa API oficial | — | Sim | `providers/ebay.provider.ts:46-53`; `providers/etsy.provider.ts:36-44` |
| 32 lojas Awin (Magazine Luiza … HP) | API oficial Awin Link Builder `POST /publishers/{id}/linkbuilder/generate` com JSON do usuário (`apiToken`, `publisherId`, `advertiserId`) | Usuário | Sim, `hostPattern` por loja | `awin/awin-link-builder.service.ts:44-102`; ex.: `providers/adidas.provider.ts:15,27` |
| Awin (outras) | Mesma API Awin | Usuário | **Não**: aceita qualquer URL | `providers/awin-generic.provider.ts:28` |
| TikTok Shop, Lazada | Sem provider: 501 | — | — | `marketplace-provider.registry.ts:76-81` |

Temu não existe no enum nem em providers (change `adicionar-temu-awin` não implementada).

## Regras

| ID | Nome | Status | Prior. | Regra / comportamento | Evidência | Testes |
|---|---|---|---|---|---|---|
| BR-MKT-001 | Só integração oficial por loja | parcial | P0 | Cada loja passa por um provider registrado; dados de produto só pela API oficial do provider, nunca raspando a página da loja (o scanner do monitor lê só páginas de **listagem**, ver [OFFER_MONITOR.md](OFFER_MONITOR.md)). Prévia só chama hosts fixos oficiais com ID extraído por regex (sem SSRF). Chaves por usuário (BR-MKT-002) | `marketplace-provider.registry.ts:52-81`; `providers/mercado-livre.provider.ts:59,110` | `marketplace-provider.registry.spec.ts:32-71` |
| BR-MKT-002 | Comissão é do usuário que gerou o link | implementada: chave por usuário | P0 | Shopee, AliExpress, eBay e Rakuten leem as chaves do próprio usuário (`MarketplaceTag`, cifradas em repouso; nada em env). Sem chave cadastrada: 400 `Cadastre as chaves de <Loja> em Credenciais para usar esta loja`. Prévia, conferência de preço, composer e monitor passam a credencial do dono. Chaves antigas de ambiente foram removidas | `marketplace-credential-schema.ts`; `providers/store-credential.ts`; `marketplace-tags.service.ts` (`getDecryptedTag`) | `marketplace-credential-schema.spec.ts`; `marketplace-preview.service.spec.ts` |
| BR-MKT-003 | Registry válido no boot | implementada | P2 | Boot falha se provider não declara loja ou se duas reivindicam a mesma; loja sem provider = 501 | `marketplace-provider.registry.ts:52-81` | `marketplace-provider.registry.spec.ts:32,39,48,55,71` |
| BR-MKT-004 | Um ID de afiliado por usuário e loja | implementada | P1 | Upsert por `@@unique([userId, marketplace])`; tag criptografada em repouso e nunca devolvida (só id, loja, data) | `marketplace-tags.service.ts:6-47`; `prisma/schema.prisma:603` | sem teste |
| BR-MKT-005 | Validação do ID de afiliado | parcial | P2 | Só enum + string não vazia; o JSON da Awin só é validado ao gerar o link (#196) | `dto/set-marketplace-tag.dto.ts:5-10`; `awin/awin-link-builder.service.ts:91-102` | sem teste |
| BR-MKT-006 | Prévia de produto por URL | parcial | P1 | `POST /marketplace/preview`: exige JWT e URL válida. Hoje tem limite de taxa na rota (20/min), cota mensal no `PlanAccessService` (`MarketplacePreviewUsage`) e timeout (`fetchWithTimeout`); usa a credencial do próprio usuário (`marketplace-preview.service.ts:44-47`, BR-MKT-002, sem chave a loja responde o erro de credencial) e o `PlanAccessService` (`assertCanPreviewMarketplace`) já barra assinatura inválida e plano sem prévia (#79, #209). Lojas Awin dão 501 na prévia. **Candidata a OpenSpec** | `marketplace-preview.controller.ts:11-14`; `providers/adidas.provider.ts:30-34` | sem teste |
| BR-MKT-007 | Timeout em chamadas externas | parcial | P2 | `fetchWithTimeout` já é usado nos providers (AliExpress, eBay) e no Awin; falta conferir que nenhum `fetch` de `modules/marketplace/` ficou de fora (#59) | `awin/awin-link-builder.service.ts`; `providers/aliexpress.provider.ts`; `providers/ebay.provider.ts` | sem teste |
| BR-MKT-008 | Catálogo compartilhado e curado | implementada | P1 | `Product` não tem `userId`. Criar, editar, excluir, aprovar, rejeitar e arquivar: só ADMIN (papel lido do banco). Criado por ADMIN já nasce `APPROVED` | `products/products.service.ts:46,54,215,232,351-360`; `products/products.controller.ts:94-113` | `products.service.spec.ts:63,76,89` |
| BR-MKT-009 | Sugestão de produto pelo usuário | implementada | P2 | Qualquer usuário sugere; produto nasce `PENDING` com `suggestedByUserId` e `AuditLog`; aprovar/rejeitar notifica quem sugeriu. Sem teto de sugestões por usuário (#81) | `products/products.service.ts:79-99,239-281` | `products.service.spec.ts:273-317,335` |
| BR-MKT-010 | Só produto aprovado é visível | implementada | P1 | `GET /products[/:id]` (público) e API pública só mostram `APPROVED`; outro status = 404. `limit` 1-50, `page` ≥ 1 | `products/products.service.ts:104,175`; `dto/find-products-query.dto.ts:5-16` | `products.service.spec.ts:98-110`; `products.controller.spec.ts:89-107` |
| BR-MKT-011 | Visualização contada uma vez por IP | implementada | P3 | Uma visualização por (produto, sha256(IP)) a cada 1800 s; Redis fora do ar = sem dedupe | `products/products.service.ts:35,180-191` | `products.service.spec.ts:130-176` |
| BR-MKT-012 | Preço e preço original | parcial | P2 | `Float?`; DTO exige positivo. Criar ou atualizar produto com `originalPrice < price` na mesma requisição é recusado com 400 (evita "de/por" falso, BR-CONT-001). Com um só campo no PATCH não confere contra o banco; `Float` não é exato (#225) | `products/products.service.ts` (`assertOriginalPriceNotBelowPrice`); `dto/create-product.dto.ts:16-22` | `products.service.spec.ts` ("preço original") |
| BR-MKT-013 | Excluir produto | parcial | P2 | Visualização, feedback e produto de campanha usam `Restrict`: excluir produto visto vira **500** (#85). Link de afiliado fica com `productId = null` | `prisma/schema.prisma:128,154,588` | sem teste |
| BR-MKT-014 | Categorias | implementada | P3 | Escrita só ADMIN, leitura pública; nome único na criação; exclusão bloqueada com produtos ligados. Atualização não checa nome duplicado (P2002 → 500) | `categories/categories.controller.ts:14-45`; `categories/categories.service.ts:17-24,52-59,71-73` | `categories.controller.spec.ts:36,45`; `categories.service.spec.ts:39,71,81` |
| BR-MKT-015 | Novas lojas só por API oficial | ausente (planejada) | P3 | Temu (`adicionar-temu-awin`), Hotmart/Shein (#183) e contract tests (`add-marketplace-provider-contract-tests`) não implementados | — | — |

## Regras das APIs oficiais (lidas em 2026-11-16)

Só entra aqui o que foi lido na documentação oficial. "NÃO LIDO" = a página não carregou na leitura; a regra não
está verificada e não deve virar código por memória.

| Programa | Regra | Fonte | No código |
|---|---|---|---|
| Awin | Limite de **20 chamadas por minuto por usuário**; o Link Builder gera até 100 links por requisição | help.awin.com/apidocs/introduction-to-awins-apis, `/generatelink` | 429 da Awin vira 429 com mensagem clara (`awin-link-builder.service.ts`); sem fila nem throttle próprio ainda |
| Awin | Link curto não sai no endpoint em lote; cota diária de links curtos; anunciante sem permissão responde `deeplinkNotPermitted` | help.awin.com/apidocs/generatebatchlinks, `/quota` | não usamos link curto nem lote |
| Amazon (versão **amazon.com**, a BR não carregou) | Aviso "As an Amazon Associate I earn from qualifying purchases" visível; sem encurtador que esconda o destino; preço só com data/hora e cache de até 24 h; sem rastreio/alerta de preço sem autorização; link em e-mail, SMS e mensagem direta só para quem aderiu (opt-in); tag só para comissão da Amazon | affiliate-program.amazon.com/help/operating/agreement e `/policies` | aviso de afiliado já existe (`withAffiliateDisclosure`); preço com data/hora e cache de 24 h **não implementados**: conferir o texto em português antes |
| Amazon **BR** (lido em 2026-12-09; Políticas "Atualizado: 14 de abril de 2026") | `tag` como parâmetro da URL (Requisitos cl. 2(b)). Sem encurtador que não deixe claro o redirecionamento à Amazon (6(w)); "Link de Redirecionamento" é o que leva à Amazon sem ação afirmativa do cliente no site intermediário (Regulamento 2(e)); proibido obscurecer a URL do seu site (6(v)) e usar a tag fora do Site declarado (6(g)); links por e-mail, SMS e DM só se solicitados (cl. 4; WhatsApp não é citado); preço e disponibilidade só pela API oficial de produtos (2(b)); a PA-API 5 está sendo substituída pela Creators API (pede vendas qualificadas recentes) | associados.amazon.com.br/help/operating/policies/ | **O `/r/:id` na Amazon não é claramente permitido** (leitura do texto, não parecer jurídico): decisão do dono, ver abaixo |
| Awin (lido em 2026-12-09) | Auth do Link Builder aparece como cabeçalho `Authorization` e como `accessToken` na query; limite atual "5 requisições por segundo por usuário" nas APIs novas e "20 por minuto" nas legadas (classe do Link Builder não conferida) | help.awin.com/apidocs/generatelink, `/introduction-1` | conferir a forma de auth em `awin-link-builder.service.ts` |
| Magazine Luiza | O programa próprio é Parceiro/Influenciador Magalu (Vitrine em magazinevoce.com.br); o contrato não cita Awin, API nem encurtador. **Que a Magalu seja anunciante ativa na Awin NÃO está provado** | parceiromagalu.com.br/divulgador/venda-mais/post/contrato-do-divulgador.html | provider Magalu via Awin segue **não verificado** |
| Mercado Livre (lido em 2026-12-09) | Doc oficial "Itens e buscas" (developers.mercadolivre.com.br): `/items` e `/sites/{site}/search` usam `Authorization: Bearer ACCESSTOKEN`; teste real sem token: 403 `PA_UNAUTHORIZED_RESULT_FROM_POLICIES`. **A prévia só funciona se o próprio usuário cadastrar o App ID e a Secret Key do aplicativo dele em Credenciais** (opcional; BR-MKT-002, a plataforma não guarda chave de loja); o provider pede o token `client_credentials` em `/oauth/token` (endpoint existe, 400 `invalid_client` com chave falsa; fluxo com chave real não testado). Páginas de catálogo (`/p/MLB…`) ainda sem prévia (`/products` não verificado). `matt_word`, canais declarados e encurtadores: as páginas do programa são JavaScript/exigem login e **não foram lidas** | developers.mercadolivre.com.br/pt_br/itens-e-buscas | sem chave do app a prévia responde 503 com mensagem clara; geração do link segue como estava, não verificada |
| Shopee Affiliate Open API (lido em 2026-12-09 no Explorer, no Explorer V2 e nos textos da doc oficial) | Endpoint `POST https://open-api.affiliate.shopee.com.br/graphql`. Assinatura: `SHA256(Credential+Timestamp+Payload+Secret)` em hex minúsculo (SHA256 simples, não HMAC); header `SHA256 Credential=…, Timestamp=…, Signature=…`; o timestamp pode diferir até 10 min do servidor. Limite: **2000 chamadas por hora**. Erros vêm com HTTP 200: 10000 erro de sistema, 10010 sintaxe/tipo/API inexistente, 10020 assinatura incorreta ou expirada, 10030 acima do limite, 11000 erro de negócio. `generateShortLink(input:{originUrl:String!, subIds:[String]})`, cinco sub-IDs; `itemId` é `Int64` | affiliate.shopee.com.br/open_api (texto da doc) e open-api.affiliate.shopee.com.br/explorer e `/explorer/v2` | **Confere** com `shopee.provider.ts`; 10020 e 10030 passam a ter mensagem própria. 10035 não está na tabela pública (visto na resposta real) |
| AliExpress | NÃO LIDO: a referência atual da API exige login ou é JavaScript; o buscador só achou documentação antiga de outra API (gw.api.alibaba.com). Gateway, assinatura e parâmetros de `link.generate` seguem **não verificados** | openservice.aliexpress.com/doc/api.htm | pedir ao dono o texto da referência, com a conta logada |

Pendente: ler essas quatro páginas por outro caminho (navegador logado ou texto colado pelo dono) e a página de
"link disclosure" da Awin.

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
2. **Custo e bloqueio de credenciais da plataforma** pela prévia sem cota (BR-MKT-006).
3. Requisição pendurada sem timeout (BR-MKT-007) segura worker e conexão.

## Dúvidas para decisão humana

- Shopee e Rakuten creditando a conta da plataforma é intencional? Se não, desligar até existir credencial por
  usuário.
- Esconder eBay e Etsy da geração de link enquanto respondem 400?
- O catálogo continua só curado pelo ADMIN, sem produto próprio do usuário (#186)?
- Prévia de produto entra na cota do plano? Qual cota?
