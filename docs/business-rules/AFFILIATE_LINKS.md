# Links de afiliado e cliques (BR-LINK)

Gerar o link do usuário para uma loja e entregar o link da própria API de afiliados (BR-LINK-009). O `/r/:id`, que
registra cliques, atende só os links já publicados. Mecanismo por loja:
[MARKETPLACES.md](MARKETPLACES.md). Métricas sobre os cliques: [ANALYTICS.md](ANALYTICS.md). Rotas por chave de API:
[../PUBLIC_API.md](../PUBLIC_API.md).

Código: `modules/affiliate-links/` (`affiliate-links.service.ts`, `redirect.controller.ts`,
`public-affiliate-links.controller.ts`), `shared/http/is-bot-user-agent.ts`. Modelos: `AffiliateLink`,
`AffiliateLinkClick` (`prisma/schema.prisma:269-309`). Testes: `affiliate-links.service.spec.ts` (**ALS**),
`redirect.controller.spec.ts`, `test/click-attribution.e2e-spec.ts` (**E2E**).

## Regras críticas (forma completa)

### BR-LINK-001 — Gerar link exige plano válido, cota e ID de afiliado

- **Domínio:** Links · **Tipo:** comercial (cota) + técnica · **Status:** parcial · **Prioridade:** P0
- **Descrição:** o usuário só gera link com assinatura válida, dentro da cota mensal do plano e com o ID de afiliado
  daquela loja cadastrado. **A loja é a do link:** produto da Shopee gera link da Shopee, com o ID de afiliado do
  próprio usuário naquela loja (`MarketplaceProviderRegistry.marketplaceFor`); a loja escolhida na tela só vale quando
  o endereço não é reconhecido (ex.: lojas Awin). Vale também para a prévia (`POST /marketplace/preview`).
- **Objetivo de negócio:** monetizar por plano e garantir que o link credite o afiliado.
- **Ator:** usuário autenticado; também `POST /coupons/:id/share` (reaproveita o mesmo fluxo).
- **Pré-condições:** `MarketplaceTag` da loja cadastrada.
- **Validações obrigatórias:** assinatura `ACTIVE` e não vencida; `count(AffiliateLink do mês UTC) < plan.maxAffiliateLinksPerMonth`
  (nulo = ilimitado); tag existe (senão 400); provider da loja aceita a URL.
- **Fluxo esperado:** checa plano → lê a tag descriptografada → provider gera a URL → grava `AffiliateLink` →
  `AuditLog AFFILIATE_LINK_GENERATED`.
- **Fluxos alternativos:** sem tag → 400 com instrução; cota esgotada → 403; loja sem provider → 501; eBay/Etsy → 400.
- **Resultado esperado:** um link novo do próprio usuário, contado na cota.
- **Restrições/exceções (lacunas):** sem `assertUserActive` (usuário desativado com assinatura válida gera link);
  contagem e criação não são atômicas (corrida passa da cota); `productId` não é validado (inexistente → erro de FK →
  500 **depois** da chamada externa); sem dedupe por produto/loja, cada repetição consome cota.
- **Impacto no banco:** `AffiliateLink` (+ `AuditLog`).
- **Impacto na API:** `POST /affiliate-links`; `GET /affiliate-links` (escopado por `userId`). Não há editar nem excluir.
- **Evidência:** `affiliate-links/affiliate-links.service.ts:40-90`; `shared/plan-access/plan-access.service.ts:85-113`;
  valores do seed: FREE 10, STARTER 100, demais ilimitado (`prisma/seed.ts:29,42,68-133`, decisão comercial).
- **Cenários de teste:** faltam todos para a cota: 10º link no FREE passa, 11º → 403; assinatura vencida → 403;
  sem tag → 400; dois pedidos simultâneos no limite → só um passa; `productId` inexistente → 404 antes da chamada
  externa; usuário inativo → 403.

### BR-LINK-002 — Redirecionamento só para a URL gravada

- **Domínio:** Links · **Tipo:** técnica (segurança) · **Status:** implementada · **Prioridade:** P0
- **Descrição:** `GET /r/:id` é público e responde 302 para o `generatedUrl` gravado; nenhum parâmetro define o
  destino.
- **Objetivo de negócio:** o link curto não pode virar redirecionamento aberto (phishing com a marca do SIL).
- **Ator:** visitante anônimo.
- **Validações obrigatórias:** `id` existe; destino vem do banco.
- **Fluxo esperado:** busca o link → registra o clique (BR-LINK-003) → 302.
- **Fluxos alternativos:** id inexistente → 404; falha ao registrar clique não bloqueia o redirecionamento.
- **Restrições/exceções:** "Awin (outras)" aceita qualquer URL de destino na geração, então o destino depende da
  validação da própria Awin (BR-MKT-001).
- **Impacto no banco:** leitura de `AffiliateLink`, escrita de `AffiliateLinkClick`.
- **Impacto na API:** `GET /r/:id` (`@Public`), sujeito ao throttle global de 60/min por IP.
- **Evidência:** `affiliate-links/redirect.controller.ts:8-47`; `affiliate-links.service.ts:108-123`.
- **Cenários de teste:** existentes ALS:34, `redirect.controller.spec.ts:7,30`. Falta: `?url=` ou `?next=` é ignorado.

### BR-LINK-003 — Clique é deduplicado e marcado como bot ou humano

- **Domínio:** Links · **Tipo:** técnica (antifraude de métrica) · **Status:** parcial · **Prioridade:** P1
- **Descrição:** cada clique grava `AffiliateLinkClick`; repetições do mesmo IP no mesmo link dentro da janela não
  contam; user-agents de bot/preview são gravados com `isBot = true` e saem das métricas.
- **Objetivo de negócio:** métrica de clique confiável, sem inflar por recarga ou pré-visualização de link.
- **Ator:** visitante anônimo.
- **Validações obrigatórias:** chave Redis `(linkId, sha256(ip))` com `SET NX` e TTL `CLICK_DEDUP_SECONDS`
  (padrão 600 s); regex de UA (`bot`, `crawler`, `whatsapp`, `telegrambot`, `curl`, `headlesschrome`, `preview`…).
- **Fluxos alternativos:** Redis fora → sem dedupe (fail-open); sem IP → sem dedupe; UA vazio conta como humano.
- **Restrições/exceções:** dedupe só por IP (troca de IP/IPv6 contorna); cliques do próprio dono contam; com
  `TRUST_PROXY_HOPS = 0` atrás do nginx todos os visitantes têm o mesmo IP e só 1 clique por link a cada 10 min é
  registrado (#25).
- **Impacto no banco:** `AffiliateLinkClick` guarda **IP em claro** e UA; anonimizados após
  `ANALYTICS_LOG_RETENTION_DAYS` (padrão 90) pelo `data-retention`.
- **Evidência:** `affiliate-links.service.ts:152-177`; `shared/http/is-bot-user-agent.ts:12-17`;
  `config/env.schema.ts:104,107`; `data-retention/data-retention.service.ts:19-29`.
- **Cenários de teste:** existentes ALS:45-81,181-198; E2E:114,130; `is-bot-user-agent.spec.ts:4-23`. Faltam: atrás
  de proxy com `TRUST_PROXY_HOPS` correto, dois IPs diferentes = 2 cliques; Redis fora = clique gravado.

## Demais regras (forma compacta)

| ID | Nome | Status | Prior. | Regra / comportamento | Evidência | Testes |
|---|---|---|---|---|---|---|
| BR-LINK-004 | Atribuição do clique ao post (`?t=`) | implementada | P1 | `?t=<salesPostTargetId>` só é aceito se o post daquele alvo usa o mesmo link; senão o clique é gravado sem origem. Nunca bloqueia o redirect. Não há coluna de campanha no clique (vem pelo post) | `affiliate-links.service.ts:117,130-148` | ALS:91-162; E2E:58,82,146,176 |
| BR-LINK-005 | Link é do usuário que o gerou | implementada | P0 | Listagem escopada por `userId`; API pública usa o dono da chave e ignora `?userId` | `affiliate-links.service.ts:82-90`; `public-affiliate-links.controller.ts:15-28` | `public-affiliate-links.controller.spec.ts:32,40,52` |
| BR-LINK-006 | Link de outro usuário nunca é exposto | implementada | P0 | `GET /public-api/products/random` devolve só o link do dono da chave (`request.apiKeyUserId`) e `affiliateLinks: []` se ele não tem; o detalhe de campanha também filtra por `userId` (#35) | `products/products.service.ts` (`findRandomApproved`); `products/public-products.controller.ts` (`random`); `campaigns/campaigns.service.ts` (`campaignInclude`) | `public-products.controller.spec.ts`; `products.service.spec.ts`; `response-leaks.spec.ts` |
| BR-LINK-007 | Um link por usuário e cupom | implementada | P1 | `@@unique([userId, couponId])`; `share` idempotente. Para produto/loja não há dedupe | `prisma/schema.prisma:284`; ver [COUPONS.md](COUPONS.md) | `coupons.service.spec.ts:102-161` |
| BR-LINK-008 | Proteção de link contra abuso de redirect | parcial | P2 | Throttle global 60/min por IP em `/r/:id`; sem limite por link | `app.module.ts:56-72` | sem teste |
| BR-LINK-009 | O link entregue é o da API de afiliados | implementada | P0 | Decisão do dono (2026-12-30): tela, copiar, publicações, cupons e bots usam o `generatedUrl` da loja, nunca o `/r/:id`. Publicações novas não contam cliques no SIL (BR-LINK-003 e 004 valem só para links `/r/` já postados) | `affiliate-links.service.ts` (`withShortUrl`); `composer.service.ts`; `campaigns.service.ts` | `affiliate-links.service.spec.ts`; `composer.service.spec.ts`; `campaigns.service.spec.ts` |

## Inconsistências

- Comentário em `public-products.controller.ts:31-33` diz que a API não deveria dividir teto por IP; o throttler
  `api-key` é por IP (60/min). `PUBLIC_API.md:43` descreve o comportamento real.
- `SECURITY_ISSUES.md` item 1 ("ownership em `registerClickAndGetTarget`") não corresponde mais ao código: o
  redirect é público por desenho e a atribuição `?t=` é validada (BR-LINK-004).

## Riscos de negócio

1. ~~Vazamento de link monetizado entre usuários pela API pública (BR-LINK-006).~~ Corrigido pela #35.
2. Cota de links furável por corrida e por usuário desativado (BR-LINK-001).
3. Clique inflado por troca de IP ou suprimido por IP de proxy (BR-LINK-003); IP em claro por 90 dias (LGPD, ver
   [SECURITY_AND_COMPLIANCE.md](SECURITY_AND_COMPLIANCE.md)).

## Dúvidas para decisão humana

- Pode haver vários links do mesmo usuário para o mesmo produto e loja, cada um consumindo cota?
- Link pode apontar para produto `PENDING`/`REJECTED`?
- Guardar o IP do clique em claro por 90 dias ou só o hash?
- Excluir cliques do próprio dono das métricas?
