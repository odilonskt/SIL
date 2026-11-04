## Why

Cinco endpoints do backend aceitam abuso barato de quem não tem conta (ou de qualquer conta gratuita). Todos foram
confirmados lendo o código:

- **a) `GET /products` sem teto.** `products.controller.ts` (linhas 53-59) faz `Number(limit)` e
  `products.service.ts` (linha 116) usa `take: limit`: `?limit=100000000` despeja o catálogo inteiro (com
  `category` e contadores) numa resposta só. `?page=abc` vira `NaN`, o `skip` do Prisma recebe `NaN` e a rota responde
  500. A rota de API por chave já limita (`public-products.controller.ts`, `toBoundedInt`, teto 50); a rota pública
  pelo navegador não.
- **b) Views e cliques inflados sem login e sem dedupe.** `ProductsService.findOne` (linhas 144-152) grava
  `ProductViewLog` **antes** de conferir existência e status: produto PENDING/REJECTED também ganha log, e id
  inexistente estoura a FK (500). `GET /r/:id` (`redirect.controller.ts`, público) grava um `AffiliateLinkClick` por
  requisição (`affiliate-links.service.ts`, linhas 82-97). Resultado: click fraud (a métrica de CTR do dono do link
  é inventada por quem repete a URL) e duas tabelas que crescem sem limite, com `ip` e `userAgent` guardados para
  sempre (dado pessoal sem prazo).
- **c) Inscrição de status sem consentimento.** `POST /status/subscribe` (`health.controller.ts` 49-52,
  `status-subscription.service.ts` 17-31) cria o inscrito e **envia e-mail a cada chamada**, para qualquer endereço:
  alguém digita o e-mail de uma vítima em loop (mail bomb) e a vítima entra nos broadcasts de incidente. O
  cancelamento é `GET /status/unsubscribe?token=` (linhas 55-59): scanners de e-mail e pré-fetch de links disparam o
  GET e cancelam a inscrição de quem não pediu.
- **d) `/status` caro e sem cache.** `GET /status` é público e isento dos dois throttlers (intencional, é o
  healthcheck do Docker), mas cada chamada faz uma query no banco e abre **uma conexão Redis nova**
  (`health.service.ts` 45-62). Um loop de requisições vira carga em Postgres e Redis sem custo para o atacante.
- **e) IA sem plano e sem cota.** `POST /content-templates/ai-generate` (`content-templates.controller.ts` 27-30)
  exige só login; `AiContentService.generatePersuasiveCopy` chama a API da Anthropic com a chave da plataforma
  (`ANTHROPIC_API_KEY`), até 512 tokens por chamada. O teto efetivo hoje é o limite global por IP (60/min), ou seja,
  cerca de 60 chamadas pagas por minuto por IP, por qualquer conta, inclusive FREE.

Quem sente: o dono da plataforma (custo de IA e carga), donos de links (métricas falsas), vítimas de mail bomb e
qualquer visitante da página de produtos.

Importante: os limites **por IP** desta change só funcionam depois de `fix-client-ip-trust-proxy` (hoje, atrás do
nginx, todo IP é o do proxy). Os itens que não dependem de IP (teto de `limit`, checagem antes do log, double
opt-in, cache do `/status`, cota de IA por usuário) funcionam já.

## What Changes

- **a)** `GET /products` passa a validar `page` (inteiro, mínimo 1) e `limit` (inteiro, 1 a 50, padrão 10) por DTO
  de query (modelo: `feedback/dto/find-feedback-query.dto.ts`), com 400 para valor inválido. Como o frontend chama
  `/products?limit=100` em três componentes, eles passam a pedir `limit: 50` (grupo `frontend`, **antes** do
  backend). A rota por chave não muda.
- **b)** `findOne` confere existência e `APPROVED` antes de qualquer escrita (404 sem log). Views e cliques passam a
  ter dedupe por IP + alvo numa janela (Redis, `SET NX EX`), com falha aberta (se o Redis cair, o redirect e a página
  continuam funcionando). Retenção: um job diário anonimiza `ip`/`userAgent` de registros com mais de N dias
  (`ANALYTICS_LOG_RETENTION_DAYS`, padrão 90) sem apagar linhas, para os totais de analytics não mudarem.
- **c)** Double opt-in: `POST /status/subscribe` cria inscrição **não confirmada** e envia no máximo um e-mail de
  confirmação por endereço por hora; resposta idêntica para endereço novo, pendente ou já confirmado. Só inscritos
  confirmados recebem broadcast. Confirmação e cancelamento passam a ser `POST` com token no corpo, atrás de duas
  páginas do frontend; o `GET /status/unsubscribe` antigo vira redirecionamento sem efeito colateral (mantém e-mails
  já enviados funcionando). Throttle de 5/min por IP no `subscribe`. Inscrições não confirmadas expiram (limpeza
  no mesmo job de retenção). Migração: novas colunas em `StatusSubscriber`.
- **d)** `HealthService.check` guarda o relatório por 5 s em memória (e compartilha a sondagem em andamento), no
  máximo uma query e uma conexão Redis por janela, por instância. O código HTTP (200/503) continua refletindo o
  relatório.
- **e)** `POST /content-templates/ai-generate` **não** usa `PlanFeatureGuard` (`apiEnabled` bloquearia FREE e STARTER); `PlanAccessService.assertCanGenerateAi`
  verifica conta ativa, cota mensal (`Plan.maxAiGenerationsPerMonth`: FREE 10, demais planos 100) e limite de
  5 gerações por minuto **por usuário** (`AI_MAX_GENERATIONS_PER_MINUTE`). Migration de IA já criada
  (`20261103000000_ai_generation_quota`); `AiGeneration` tem `cached` (cache hit não consome cota, mas conta no minuto).
- Fora de escopo (só registrado): detecção de bots/fraude distribuída (muitos IPs); retenção de `AuditLog`,
  `RequestLog` e `ApiKeyRequestLog`; guardar o `unsubscribeToken` com hash (hoje fica em texto no banco); captcha;
  paginação por cursor; ajustar o limite global de 120/60 por minuto; valores finais das cotas por plano (o seed
  recebe valores iniciais, ver `design.md`).

## Capabilities

### New Capabilities
- `catalog-listing-limits`: paginação validada e com teto na listagem pública de produtos.
- `public-tracking-integrity`: views e cliques só de alvo válido, sem repetição por IP na janela, com retenção.
- `status-subscription-consent`: inscrição de status com confirmação por e-mail, throttle e cancelamento sem efeito em GET.
- `health-check-cache`: relatório de `/status` em cache curto.
- `ai-generation-quota`: geração de texto por IA só com plano, por minuto por usuário e por mês.

### Modified Capabilities
<!-- nenhuma em `openspec/specs/`. A change aberta `add-specs-for-untested-modules` cria `service-status` com cenários sobre `GET /status/unsubscribe`; ver Impact. -->

## Impact

- **Backend**: `products/products.controller.ts`, novo `products/dto/find-products-query.dto.ts`,
  `products/products.service.ts` (`findOne`), `affiliate-links/affiliate-links.service.ts`
  (`registerClickAndGetTarget`), novo `shared/redis/` (`RedisModule`, `RedisService`), novo módulo de retenção com
  fila BullMQ, `health/` (controller, service, `status-subscription.service.ts`, DTOs novos),
  `shared/mail/mail.service.ts` (e-mail de confirmação; links de cancelamento apontam ao frontend),
  `content/` (controller, módulo, `ai-content.service.ts`), `shared/plan-access/plan-access.service.ts`,
  `config/env.schema.ts` (`ANALYTICS_LOG_RETENTION_DAYS`).
- **Banco**: duas migrations. IA, já criada: `20261103000000_ai_generation_quota` (`Plan.maxAiGenerationsPerMonth`
  com backfill FREE 10 / demais 100, tabela `AiGeneration`). `StatusSubscriber`, a criar com timestamp posterior
  (`confirmedAt`, `confirmTokenHash`, `confirmExpiresAt`, `confirmationSentAt`; linhas existentes viram confirmadas).
  `prisma migrate deploy`, nunca `migrate reset`. `prisma/seed.ts` ganha a coluna nova; `AI_MAX_GENERATIONS_PER_MINUTE`
  entra no `env.schema.ts`.
- **Frontend** (grupo pequeno): `affiliate-links-list.tsx`, `automation-wizard.tsx`, `feedback-list.tsx` (`limit: 50`);
  páginas `app/status/confirm` e `app/status/unsubscribe`; textos em `messages/*.json` (7 idiomas).
- **Env**: `ANALYTICS_LOG_RETENTION_DAYS` (opcional, padrão 90). Reutiliza `REDIS_URL` e `FRONTEND_URL`.
- **Coordenação**: `fix-client-ip-trust-proxy` (limites por IP); `add-specs-for-untested-modules` (cria os testes de
  `health` e o cenário de `GET /status/unsubscribe` que esta change troca por `POST`: aplicar aquela primeiro e
  atualizar esses testes aqui, antes do código); `fix-prod-compose-runtime` (sua verificação 3.2 derruba o Redis e
  consulta `/status`: com o cache, esperar 6 s antes de conferir o 503).
