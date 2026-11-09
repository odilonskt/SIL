## Why

### Contexto (verificado em `develop`, 2026-11-06)

- **Não existe analytics de produto.** Nenhum script de terceiros. `NEXT_PUBLIC_GA_ID`, `NEXT_PUBLIC_SENTRY_DSN` e
  `NEXT_PUBLIC_ENABLE_ANALYTICS` estão só em `packages/frontend/.env.example`, sem uso em `src/`. O que hoje se chama
  "analytics" (`hooks/analytics-provider.tsx`, `GET /analytics/*`) são cliques em links de afiliado, não uso do produto.
- **O backend não tem endpoint de eventos nem de consumo.** Controllers existentes: `activity` (`GET /activity/me`,
  log de atividade), `analytics`, `payments` (`GET /payments/me` devolve o plano com `maxAiGenerationsPerMonth`,
  `maxAffiliateLinksPerMonth`, `maxPublicationsPerMonth` e `maxApiRequestsPerMonth`, **sem o quanto foi usado**).
- **Tokens de IA não são registrados.** `AiGeneration` (`schema.prisma:60`) guarda só `userId`, `productId`, `cached` e
  `createdAt`. `PlanAccessService` conta **gerações** por mês (`plan-access.service.ts:136-162`). O `usage.input_tokens`
  e o `usage.output_tokens` da resposta da Anthropic são descartados (`limitar-ia-conteudo`).
- **Consentimento prometido e não implementado.** `app/privacy/page.tsx` (seção 6) diz "Cookies não essenciais (ex.:
  preferências, analytics) só são ativados com seu consentimento". Não existe banner nem preferência de consentimento.

### Motivação
O dono quer saber quais recursos são usados (sessões, páginas, cliques e formulários concluídos), e o usuário quer ver
quanto da cota já consumiu antes de bater no limite (hoje ele só descobre pelo 403). As duas coisas precisam de backend:
**o frontend só envia eventos e só mostra números que o backend devolve**.

## What Changes

- **Cliente de eventos** (`lib/analytics.ts`, envio por `lib/api.ts`): `page_view`, `feature_used`, `button_clicked` e
  `form_completed` com propriedades de uma lista fechada, `session_id` aleatório em `sessionStorage` com rotação após
  30 min de inatividade, lotes de até 20 eventos e nenhum dado pessoal.
- **Consentimento:** banner com "Aceitar" e "Recusar" de mesmo destaque e o link "Preferências de cookies" no rodapé.
  Nada é enviado antes do aceite. Global Privacy Control (GPC) conta como recusa. A chave `NEXT_PUBLIC_ENABLE_ANALYTICS=false`
  desliga tudo.
- **Medidor de consumo** (`components/usage/usage-meter.tsx`) no dashboard e em `/settings/billing`: usado/limite por
  métrica vindo de `GET /usage/me`, alertas em 50/75/90/100%, "Ilimitado" quando o limite é nulo. Tokens só aparecem se o
  backend os devolver. **Nunca há estimativa no cliente.**
- **Contratos de backend** em `design.md` (D1, D2): dependência bloqueante, numa change de backend própria.

## Capabilities

### New Capabilities
- `frontend-product-analytics`: eventos de uso, sessão anônima, consentimento e ausência de dado pessoal.
- `frontend-usage-meter`: exibição do consumo do plano com alertas por limiar, só com valores do backend.

### Modified Capabilities
- Nenhuma em `openspec/specs/`.

## Impact

- **Regras e specs afetadas:** `CLAUDE.md` ("Plan and subscription limits go through `PlanAccessService`", "Every route is
  authenticated and rate-limited", "Business logic lives in the owning module's service"), `packages/frontend/CLAUDE.md`
  (todo acesso ao backend passa por `lib/api.ts`), `frontend-security-headers` (`connect-src` só para a API, então nenhum
  script de terceiros), `limitar-ia-conteudo`/`ai-generation-quota` (fonte da contagem de IA),
  `harden-api-keys-and-pii-retention` (retenção), `dashboard-completo` (teto de 5 blocos na visão geral: o medidor
  substitui ou entra num bloco existente, ver Perguntas abertas), `harden-frontend-session-state` (lista permitida de
  armazenamento: `sil-analytics-session`, `sil-consent`).
- **Frontend (fase 2):** `lib/analytics.ts`, `lib/api.ts` (`sendEvents`, `getMyUsage`),
  `components/consent/consent-banner.tsx`, `components/usage/usage-meter.tsx`, `app/providers.tsx` (page_view por mudança
  de rota), `components/home/site-footer.tsx`, `app/privacy/page.tsx` (texto, depois de revisão jurídica), 7
  `messages/*.json`.
- **Backend (outra change, pré-requisito):** módulo de eventos (`POST /events`), `GET /usage/me` em
  `PlanAccessService` e, se aprovado, colunas de tokens em `AiGeneration` (migration nova).
- **Sem** dependência nova nem script de terceiros.

## Plano de testes

- Unidade: `analytics.test.ts` cobre: sem envio antes do consentimento, com recusa e com GPC; normalização de caminho
  (`/products/123?x=1` → `/products/[id]`); propriedade fora da lista é descartada; rotação do `session_id`; lote de 20; fila
  limitada a 50; falha de envio nunca lança; chave de desligamento. `usage-meter.test.tsx` cobre 0/49/50/75/90/100/120%,
  limite nulo, métrica ausente, tokens ausentes e erro mostrado como erro (não como zero), além do anúncio em `LiveRegion`
  uma vez por limiar.
- Acessibilidade: axe no banner e no medidor (`role="progressbar"` com `aria-valuenow`/`aria-valuemax`). O foco do banner
  não fica preso e ele é operável por teclado.
- Contrato: com o backend pronto, `qa` confere que um evento com `email` em `props` é recusado ou descartado pelo servidor e
  que `GET /usage/me` só devolve dados do usuário do cookie.
- Manual: recusar, aceitar e revogar, conferindo na aba Rede que nenhum `POST /events` sai sem aceite.

## Perguntas abertas (decisão humana)

1. **Base legal (LGPD):** consentimento (padrão desta change, coerente com a política atual) ou legítimo interesse para
   analytics primeira-parte? A segunda opção exige mudar a política com revisão jurídica.
2. **Eventos anônimos em páginas públicas** (antes do login, com consentimento): aceitar? Exige `POST /events` `@Public`
   com throttling.
3. **Retenção:** sugestão de 90 dias de evento bruto e 13 meses de agregado sem `userId`. Precisa de decisão e de texto
   na política (seção 7).
4. **Tokens de IA:** medir **gerações** (já contadas, sem migration) ou também **tokens** (gravar `input_tokens` e
   `output_tokens` em `AiGeneration`, com migration)? O plano limita gerações, não tokens. Mostrar tokens sem limite em
   tokens pode confundir.
5. **Lugar do medidor:** a visão geral do dashboard tem teto de 5 blocos (`site-minimalist-design`). O medidor entra em
   `/settings/billing` e, na visão geral, só como alerta quando passar de 75%? (Padrão proposto.)
6. **GPC/DNT:** tratar GPC como recusa (padrão proposto) e ignorar `DNT` (obsoleto)?
