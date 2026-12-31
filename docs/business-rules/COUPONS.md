# Cupons de afiliado (BR-COUP)

Cupom aqui é **cupom de loja** (marketplace) que o afiliado divulga. Nenhum cupom dá desconto no plano do SIL: os
pagamentos não leem `Coupon` (o único desconto do SIL é o de indicação, [REFERRALS.md](REFERRALS.md)).

Modelo, endpoints e limites do v1 já estão em [../AFFILIATE_COUPONS.md](../AFFILIATE_COUPONS.md); este arquivo só
dá IDs às regras, aponta a evidência e registra o que diverge. Código: `modules/coupons/`. Modelo: `Coupon`
(`prisma/schema.prisma:368-391`); `AffiliateLink.couponId` (`:281-287`).

## Regra crítica (forma completa)

### BR-COUP-001 — Só cupom válido é listado, compartilhado ou publicado

- **Domínio:** Cupons · **Tipo:** comercial (honestidade) + técnica · **Status:** implementada · **Prioridade:** P0
- **Descrição:** cupom só aparece, gera link ou entra num post se `status = ACTIVE` e `startsAt ≤ agora < expiresAt`.
  Importado também exige `removedAt` nulo e o provedor ligado e liberado para clientes.
- **Objetivo de negócio:** não divulgar cupom vencido (propaganda enganosa e frustração do comprador).
- **Ator:** usuário (listar, compartilhar), sistema (campanha).
- **Validações obrigatórias:** filtro único `coupon-validity.ts`; revalidação na hora do envio da campanha.
- **Fluxos alternativos:** `share` de cupom vencido, pausado ou futuro → 404; template com `{cupom}`/`{validade}` e
  oferta sem cupom válido → oferta pulada; nenhuma sobra → 404 sem post.
- **Compositor (`POST /sales-posts/compose`):** usa o cupom do link já existente (`AffiliateLink.couponId`, o link compartilhado de `/coupons`), só se for vendável **no horário em que o post sai** (`scheduledAt`, ou agora em rascunho e publicar). Cupom vencido, pausado ou futuro some do texto, como se não houvesse cupom. Link recém-criado não tem cupom.
- **Aprovação de rascunho:** `approve` recusa (409) quando o cupom do link do post venceu, foi pausado ou ainda não
  começou **e** o código dele aparece no texto de algum destino; cupom do link que não está no texto não bloqueia. O
  rascunho guarda só o texto final, então não dá para remover a linha do cupom: o usuário rejeita e gera outro
  (`sales-posts.service.ts`, `assertCouponStillValid`; testes em `sales-posts.service.spec.ts`).
- **Impacto no banco:** leitura de `Coupon`; `AffiliateLink(userId, couponId)` único.
- **Impacto na API:** `GET /coupons`, `POST /coupons/:id/share`, execução de campanha.
- **Evidência:** `coupons/coupon-validity.ts:2-4`; `coupons.service.ts:117-165`; `campaigns/campaigns.service.ts:196-257`; `composer/composer.service.ts` (`findActiveCoupon`).
- **Cenários de teste:** existentes `coupons.service.spec.ts:88,102-161,184`; `campaigns.service.spec.ts:326,334,369`; `composer.service.spec.ts` ("com o cupom do link");
  `affiliate-coupons.realdb.qa.spec.ts:90,186`. Aprovar rascunho com cupom vencido → recusado (`sales-posts.service.spec.ts`).

## Demais regras (forma compacta)

| ID | Nome | Status | Prior. | Regra / comportamento | Evidência | Testes |
|---|---|---|---|---|---|---|
| BR-COUP-002 | Cupom é curado pelo ADMIN | implementada | P1 | CRUD em `/admin/coupons` com `@Roles('ADMIN')`; USER → 403; auditoria sem o código | `coupons.controller.ts:23-54`; `coupons.service.ts:81-111` | `coupons.service.spec.ts:193,202` |
| BR-COUP-003 | Validação do cupom | implementada | P1 | `expiresAt > startsAt`; PERCENT 1-100; FIXED > 0; FREE_SHIPPING sem valor; OTHER só em oferta importada; `targetUrl` https aceita pelo provider da loja (sem provider → 400); `code` 1-64, `title` 1-120, `terms` ≤ 500 | `coupons.service.ts:39-74`; `dto/coupon.dto.ts:16-62` | `coupons.service.spec.ts:65-80,210-243` |
| BR-COUP-004 | Compartilhar é idempotente | implementada | P1 | Um link por (usuário, cupom); corrida resolvida pelo `P2002`; passa por cota de links e tag do usuário; `couponId` nunca vem do corpo | `coupons.service.ts:137-165`; `prisma/schema.prisma:284` | `coupons.service.spec.ts:102-161` |
| BR-COUP-005 | "Usos" = cliques | implementada | P0 | Uso real no marketplace não é observável; métrica = cliques nos links do cupom (BR-ANLT-007) | `analytics/analytics.service.ts:197-215` | `analytics.coupons.spec.ts:4,37` |
| BR-COUP-006 | Excluir cupom preserva links | implementada | P3 | FK `SetNull` | `coupons.service.ts:100-106` | `coupons.service.spec.ts:250,263` |
| BR-COUP-007 | Aviso "link de afiliado" em post com cupom | implementada | P1 | Posts com cupom levam o aviso porque todo post com link de afiliado o leva, com ou sem cupom (BR-PUB-010); montado no envio por `composePublicationMessage`, sem duplicar o do template | `content/utils/publication-message.ts`; `campaigns.service.ts`; `composer.service.ts` | `campaigns.service.spec.ts`; `utils/publication-message.spec.ts`; `composer.service.spec.ts` |
| BR-COUP-008 | Ingestão por API oficial | parcial | P3 | Adapter Awin e gravação prontos, sem rota nem agendamento; importado nasce oculto ao cliente; o admin só pausa ou reativa (não edita nem exclui); o link da Awin genérica sai com o anunciante da oferta; resposta sem nenhum item reconhecido falha sem remover; código exclusivo ou que atribui a venda é descartado; nada de desconto ou código inventado (#182) | `coupons/coupon-aggregator.service.ts`; `coupons/providers/awin-coupon.adapter.ts` | `coupon-aggregator.service.spec.ts`; `awin-coupon.adapter.spec.ts` |

## Divergências com `AFFILIATE_COUPONS.md`

- O doc cita `{{couponCode}}`, `{{couponDiscount}}`, `{{couponExpires}}`; o código usa `{cupom}` e `{validade}` e não
  tem variável de desconto (`content/utils/template-syntax-migration.ts:18-24`). Atualizar o doc.
- `Coupon.code` não é único: o mesmo código pode ser cadastrado duas vezes.

## Dúvidas para decisão humana

- `code` deve ser único por loja?
- Algum cupom vai dar desconto no plano do SIL? (hoje nunca; códigos de resgate são #191)
