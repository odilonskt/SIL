# Monitor de ofertas (BR-MON)

Leitura de grupos de WhatsApp e de páginas de listagem, fila curta de ofertas e publicação automática, sempre dentro dos
limites anti-banimento. Código: `packages/backend/src/modules/offer-monitor/`. Operação, migration e troca de provedor:
[../MIGRACAO_MONITOR.md](../MIGRACAO_MONITOR.md). LGPD: [../LGPD_MONITOR.md](../LGPD_MONITOR.md). Change:
`openspec/changes/add-offer-monitor/`. Base de envio: [SOCIAL_CHANNELS.md](SOCIAL_CHANNELS.md) e
[../ZAPI_WHATSAPP_GRUPOS.md](../ZAPI_WHATSAPP_GRUPOS.md).

Decisão do dono (2026-11-18): monitorar grupos de WhatsApp e escanear páginas de listagem estão **permitidos**, com
opt-in, risco declarado e limites que protejam o número do usuário. Levantamento sobre o código desta change; valores
comerciais (tetos por plano) **não estão no código** e dependem do dono.

| ID | Regra | Status | Prior. | Detalhe | Evidência | Teste |
|---|---|---|---|---|---|---|
| BR-MON-001 | Intervalo nunca abaixo do piso anti-banimento | implementada | P0 | Piso do WhatsApp = `max(ZAPI_MIN_GAP + ZAPI_GAP_JITTER, ceil(3600 / ZAPI_HOURLY_CAP))` = 360 s com os padrões; vem do ambiente, nunca do cliente. Outros destinos: `MONITOR_MIN_INTERVAL_SECONDS` (300). "A cada 5 min" no WhatsApp é recusado (12 envios/h estouraria o teto de 10/h) | `domain/monitor-policy.ts` | `monitor-policy.spec.ts`, `monitor-management.service.spec.ts` |
| BR-MON-002 | No máximo uma publicação por ciclo, nunca em rajada | implementada | P0 | Descartes por filtro não gastam a vez (até 5 tentativas), mas só publicar consome o intervalo. O envio herda silêncio, intervalo, aquecimento e teto da Z-API | `application/monitor-tick.service.ts` | `monitor-tick.service.spec.ts` |
| BR-MON-003 | Janela do usuário cortada pelo silêncio noturno (WhatsApp) | implementada | P0 | 22h-7h em Brasília para destino Z-API; fora da janela nada roda e o ciclo não é gasto | `domain/monitor-policy.ts` (`publishHold`) | `monitor-policy.spec.ts`, `monitor-tick.service.spec.ts` |
| BR-MON-004 | A mesma oferta não sai de novo no mesmo destino em 24 h | implementada | P1 | Hash da URL normalizada (sem rastreadores nem tag de afiliado de terceiros); repetida é ignorada **sem gravar linha** | `domain/offer-identity.ts`, `application/offer-intake.service.ts` | `offer-identity.spec.ts`, `offer-intake.service.spec.ts` |
| BR-MON-005 | Fila curta com validade; excesso descarta a mais antiga | implementada | P1 | Teto 20 e validade 120 min (`MONITOR_QUEUE_MAX`, `MONITOR_OFFER_TTL_MINUTES`); promoção velha não vira post tarde | `domain/offer-queue.ts` | `offer-queue.spec.ts`, `offer-intake.service.spec.ts` |
| BR-MON-006 | O scanner só lê páginas de **listagem**, nunca página de produto de loja, e para ao primeiro bloqueio | implementada | P0 | `robots.txt` e `Retry-After` respeitados, `User-Agent` identificado, 1 site por vez entre todos os usuários, `egress-guard` em cada salto, redirect só no mesmo site, tamanho máximo. 403/429/503 ou CAPTCHA => `BLOCKED_BY_SITE` e não tenta de novo sozinho. Sem navegador, JavaScript, cookie, login nem rotação de IP | `infrastructure/http-listing.fetcher.ts`, `application/page-scan.service.ts` | `http-listing.fetcher.spec.ts`, `page-scan.service.spec.ts`, `robots.spec.ts` |
| BR-MON-007 | Dados do produto só pela API oficial do provider | implementada | P0 | Título e preço vêm de `validateProductUrl`; loja reconhecida sem consulta oficial (Amazon, Awin) => `PRODUCT_UNAVAILABLE` e a oferta **não publica**. Link encurtado é resolvido sem baixar a página final da loja | `infrastructure/provider-offer-facts.gateway.ts`, `infrastructure/http-short-link.resolver.ts` | `gateways.spec.ts`, `http-short-link.resolver.spec.ts` |
| BR-MON-008 | Nada de terceiros é guardado | implementada | P0 | Do webhook só saem `{grupo, URLs}`; texto, nome, telefone, LID e nome do grupo não têm onde ser gravados. Retenção 30 dias | `domain/omni-webhook.ts`, [LGPD_MONITOR.md](../LGPD_MONITOR.md) | `omni-webhook.spec.ts`, `group-webhook.service.spec.ts` |
| BR-MON-009 | Webhook do Omni autenticado, deduplicado e sem replay | implementada | P0 | HMAC-SHA256 sobre os 5 campos, tempo constante, tolerância 300 s, dedupe pela chave de idempotência **assinada**, por endpoint (falha fechado; o `x-webhook-delivery-id` não é assinado, então não serve de chave), 401 igual para endpoint inexistente. Descarta antes de gravar o que não é de grupo-fonte | `domain/omni-webhook.ts`, `application/group-webhook.service.ts` | `omni-webhook.spec.ts`, `group-webhook.service.spec.ts` |
| BR-MON-010 | Disjuntor: 3 falhas de envio seguidas pausam o monitor | implementada | P1 | `PAUSED_BY_GUARD`; só o usuário retoma, e retomar zera a contagem. Ritmo do canal (429) não conta como falha | `domain/monitor-health.ts`, `application/monitor-tick.service.ts` | `monitor-health.spec.ts`, `monitor-tick.service.spec.ts` |
| BR-MON-011 | Bloqueio temporário do usuário que estoura os limites | implementada | P1 | 5 violações em 60 min bloqueiam por 60 min (429, ciclos pulados, auditado). Estado derivado no Redis, sem coluna no banco. O limite por IP continua sendo o `ThrottlerGuard` global | `application/abuse-guard.service.ts` | `abuse-guard.service.spec.ts` |
| BR-MON-012 | Plano e dono: teto 0 = "não inclui"; tudo escopado por `userId` | implementada | P0 | `Plan.maxMonitors` e `maxMonitorSources` entram com 0 (a migration não libera nada); monitor, destino e endpoint de outro usuário respondem 404 | `application/monitor-management.service.ts`, `infrastructure/prisma-monitor.repository.ts` | `monitor-management.service.spec.ts`, `offer-monitor.realdb.qa.spec.ts` |
| BR-MON-013 | Origem diferente do destino; termo de risco antes de ler grupo | implementada | P0 | Evita laço (o monitor republicaria o que ele mesmo postou) e exige o aceite do termo da Z-API | `application/monitor-management.service.ts` | `monitor-management.service.spec.ts` |
| BR-MON-014 | A comissão do link é do usuário que o gerou | **contraditória** | P0 | Herdada de BR-MKT-002: Shopee e Rakuten geram link com a credencial da **plataforma**. O monitor publica sozinho, então **amplifica** o desvio. Antes de vender: credencial do Open API por usuário. **Candidata a OpenSpec** | `affiliate-links/affiliate-links.service.ts`, `marketplace/providers/shopee.provider.ts` | sem teste |

## Dúvidas para decisão humana

1. Tetos de monitores e de fontes por plano (valores comerciais).
2. Quem custeia a instância do Omni de um monitor (hoje é a conta do próprio usuário).
3. Credencial do Open API da Shopee por usuário (BR-MON-014): como o usuário a obtém e onde guardá-la.
4. O monitor de grupo deve consumir o teto diário de envio do plano ou ter teto de leitura à parte (hoje só há taxa de ingestão).
