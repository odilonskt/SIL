# Métricas (BR-ANLT)

Três coisas diferentes, que o produto **nunca** pode misturar:

| Termo | O que é | Fonte | Existe hoje? |
|---|---|---|---|
| **Clique** | Visita a `/r/:id` gravada em `AffiliateLinkClick`, sem bot (`isBot = false`) | SIL | Sim |
| **Conversão** | Pedido atribuído ao afiliado, informado pela rede (ex.: transações da Awin) | API oficial da rede | **Não** |
| **Venda confirmada / comissão** | Conversão aprovada pela rede, com valor de comissão | API oficial da rede | **Não** |

Regra de produto: o SIL não mostra conversão, venda, receita ou comissão sem dado oficial da rede, e não estima
comissão a partir de cliques. "Usos" de cupom = cliques nos links ligados ao cupom. `ReferralConversion` é a
indicação do plano do SIL ([REFERRALS.md](REFERRALS.md)) e não tem relação com estas métricas.

Código: `modules/analytics/` (`analytics.service.ts`, `public-analytics.controller.ts`), `modules/activity/`.
Testes: `analytics.service.spec.ts`, `analytics.top-products.qa.spec.ts`, `analytics.coupons.spec.ts`,
`public-analytics.controller.spec.ts`.

## Regras críticas (forma completa)

### BR-ANLT-001 — Clique não é venda

- **Domínio:** Métricas · **Tipo:** comercial (honestidade) · **Status:** implementada · **Prioridade:** P0
- **Descrição:** nenhuma métrica, rótulo ou e-mail apresenta clique como venda, conversão ou comissão, nem estima
  receita a partir de cliques.
- **Objetivo de negócio:** não prometer resultado (regra fixa do produto e de `CLAUDE.md`).
- **Ator:** sistema (API e frontend).
- **Validações obrigatórias:** campos de conversão e receita só são preenchidos com dado de API oficial; sem dado,
  vêm `null` e a UI mostra "indisponível".
- **Fluxo esperado:** `GET /analytics/campaigns/:id` devolve `conversions: null` e `estimatedRevenue: null`.
- **Fluxos alternativos:** vitrine de exemplo no frontend ("Chance de venda: ALTA", "Milhares por mês") só com o
  selo "Exemplo"/"ilustrativo" visível.
- **Resultado esperado:** o usuário nunca vê número de venda inventado.
- **Restrições/exceções:** quando houver integração de transações (#107, #231, #232), conversão e venda entram com
  a fonte e a data da rede.
- **Impacto no banco:** nenhum hoje; futuro modelo de transação por rede.
- **Impacto na API:** campos `conversions`/`estimatedRevenue` reservados e nulos.
- **Evidência:** `analytics/analytics.service.ts:456-461`; frontend `offer-showcase-card.tsx:62,120-125` com selo em
  `messages/pt.json:337,355`; nenhuma estimativa de comissão no frontend (busca por "comiss", "receita",
  "revenue", "earnings").
- **Cenários de teste:** existente `analytics.service.spec.ts:123` (nulos). Faltam: teste de UI que falha se aparecer
  valor monetário de comissão sem fonte; vitrine sem selo "Exemplo" falha.

### BR-ANLT-002 — Métricas só dos dados do próprio usuário

- **Domínio:** Métricas · **Tipo:** técnica (segurança) · **Status:** implementada · **Prioridade:** P0
- **Descrição:** toda métrica de usuário filtra pelos links e campanhas do próprio usuário (JWT) ou do dono da chave
  de API.
- **Evidência:** `analytics/analytics.service.ts:90-462` (filtros por `userId`);
  `analytics/public-analytics.controller.ts:24-42`.
- **Cenários de teste:** existentes `public-analytics.controller.spec.ts:58-125`. Falta: usuário A pede
  `/analytics/campaigns/<id de B>` → 404.

## Demais regras (forma compacta)

| ID | Nome | Status | Prior. | Regra / comportamento | Evidência | Testes |
|---|---|---|---|---|---|---|
| BR-ANLT-003 | Bot não conta | implementada | P1 | Toda métrica de usuário usa só `isBot = false` (ver BR-LINK-003) | `analytics.service.ts:90-362` | `analytics.service.spec.ts:33-69` |
| BR-ANLT-004 | Painel geral | implementada | P2 | `totalLinks`, `totalClicks`, `totalCampaigns`, `activeCampaigns` | `analytics.service.ts:90-115` | sem teste |
| BR-ANLT-005 | Cliques por loja | implementada | P2 | Agrupa cliques por marketplace | `analytics.service.ts:117-152` | `analytics.service.spec.ts:33-69` |
| BR-ANLT-006 | Top produtos | implementada | P2 | Soma por produto **antes** do corte de 10; ignora link sem produto (#89 corrigido) | `analytics.service.ts:154-192` | `analytics.top-products.qa.spec.ts:46-128` |
| BR-ANLT-007 | Cliques por cupom ("usos") | implementada | P2 | Soma cliques dos links do usuário por `couponId` | `analytics.service.ts:195-218` | `analytics.coupons.spec.ts:4,37` |
| BR-ANLT-008 | Métricas de campanha | contraditória | P1 | Publicações = `SENT`, falhas = `FAILED`, cliques por **link** (não por `salesPostTargetId`): link reaproveitado em várias campanhas conta em todas. Campo `ctr` = cliques/publicações, não é CTR (sem impressões). **Candidata a OpenSpec** | `analytics.service.ts:364-462,405-408,417,444-447,455` | `analytics.service.spec.ts:78-136` |
| BR-ANLT-009 | Métricas por canal e período | ausente | P2 | Clique grava `platform` e `salesPostTargetId`, mas nenhum endpoint agrupa por canal ou período; change `add-channel-analytics-and-plan-channels` não implementada | `prisma/schema.prisma:290-309` | — |
| BR-ANLT-010 | Conversões e vendas por API oficial | ausente | P2 | Sem integração de transações (Awin ou outra). Token Awin do usuário já existe em `MarketplaceTag` (#107, #231, #232) | — | — |
| BR-ANLT-011 | Painel admin | implementada | P3 | ADMIN/ANALYST: totais de feedback, visualizações e usuários | `analytics/analytics.controller.ts:14-19` | sem teste |
| BR-ANLT-012 | Linha do tempo de atividade | implementada | P3 | `GET /activity/me`: lista fechada de ações de auditoria do próprio usuário; `page` 1-100000, `limit` 1-50 | `activity/activity.service.ts:10-60`; `activity/dto/get-activity-query.dto.ts` | `activity.service.spec.ts`; `activity.pagination.qa.spec.ts` |
| BR-ANLT-013 | Tabelas de análise derivadas (rollup e correlação) | implementada | P2 | `AffiliateLinkClickDaily` (link x dia UTC x canal) e `ChannelPerformanceDaily` (usuário x dia x canal: posts `SENT` x cliques, 24 horas) são **derivadas** de `AffiliateLinkClick`/`SalesPostTarget`, sem robôs, e recalculadas por job de hora em hora (apaga e regrava o dia, idempotente). Sem `ip`/`userAgent`. Correlação só devolve coeficiente com `n >= 14` dias; horário só com `n >= 30` cliques; é correlação de séries, nunca causa nem venda (BR-ANLT-001) | `analytics/analytics-rollup.service.ts`, `analytics/channel-performance.service.ts` | `analytics-rollup.service.spec.ts`, `channel-performance.service.spec.ts` |
| BR-ANLT-014 | Análise por bot pronto | implementada | P2 | `GET /analytics/bots` e `/analytics/bots/:id` (`period` weekly 7d ou monthly 30d): por bot, `campaigns` (todas as campanhas do usuário com `botTemplateId`), `sent` (destinos `SENT` com `sentAt` no período), `clicks` (sem robôs, atribuídos por `salesPostTargetId` -> post -> campanha; clique sem origem fica de fora), `clicksPerSent` (cliques por envio, `null` com 0 envios; não é CTR nem conversão, BR-ANLT-001) e `topProducts` (até 3). Tudo escopado por `Campaign.userId` do JWT; bot sem campanha do usuário = 404 (#581) | `analytics/bot-analytics.service.ts` | `bot-analytics.service.spec.ts` |

## Riscos de negócio

1. Cliques de campanha contados em dobro (BR-ANLT-008) levam o usuário a decisões erradas.
2. O nome `ctr` sugere taxa de clique por visualização; renomear antes de expor em tela.
3. Qualquer tela futura de "ganhos" sem API oficial viola BR-ANLT-001.

## Dúvidas para decisão humana

- Integrar transações da Awin (primeira rede) no v2, como o backlog sugere (#232)?
- Renomear `ctr` para "cliques por publicação" ou passar a atribuir por `salesPostTargetId`?
- Quais planos têm métricas por canal (change `add-channel-analytics-and-plan-channels`)?
