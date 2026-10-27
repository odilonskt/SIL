## Why

Três problemas de severidade BAIXA, mas reais, na API pública por chave e na guarda de dados pessoais.

**1. A cota mensal da API pode ser ultrapassada, e há mais brechas nas chaves.** Verificado em
`packages/backend/src/modules/api-keys/`:

- `guards/api-key.guard.ts:80-99` (contagem em `:86`) calcula o uso do mês com `apiKeyRequestLog.count(...)`, isto é, contando linhas de
  log. Essas linhas são gravadas **depois** da resposta e em "fire and forget"
  (`interceptors/api-key-audit.interceptor.ts:37`, `void this.usageLog.record(...)`), e `record` engole falhas
  (`services/api-key-usage-log.service.ts`). Uma rajada concorrente lê a mesma contagem antes de qualquer log existir e
  passa de `maxApiRequestsPerMonth`; um log que falha ao gravar também não conta.
- A contagem é **por chave** (`where: { apiKeyId }`), e a cota (`Plan.maxApiRequestsPerMonth`) é do plano do usuário.
  Como não há limite de chaves por usuário (`api-keys.service.ts:21-35` cria quantas pedirem), N chaves dão N vezes a cota.
- **Sem escopo.** `schema.prisma:377-394` (`ApiKey`) não tem escopos: qualquer chave lê todos os endpoints de
  `public-api` (`products`, `affiliate-links` e `analytics`, todos `GET`).
- **`expiresAt` no passado é aceito.** `CreateApiKeyDto` só valida `@IsDateString()` e o service faz
  `new Date(dto.expiresAt)` sem comparar com o presente: nasce uma chave já expirada (inútil e confusa).

**2. IP e user-agent crus, sem prazo de retenção (risco LGPD).** Guardam IP e/ou user-agent em texto puro, sem nenhuma
rotina de expiração (o repositório não tem agendador nem job de retenção): `AuditLog` (`ip`, `userAgent`,
`schema.prisma:139-152`), `ProductViewLog` (`ip`, `userAgent`, `:128-137`, sem índice em `createdAt`),
`AffiliateLinkClick` (`ip`, `userAgent`, `:266-276`) e `ApiKeyRequestLog` (**só `ip`**, `:396-407`). Dado pessoal
guardado para sempre, sem finalidade que o justifique além de um prazo curto.

**3. Escrita por `id` depois de `findFirst`**, padrão que a spec `owned-resource-writes` já proíbe e que o helper
`shared/prisma/owned-write.ts` (`updateOwned`, `deleteOwned`) resolve:
`notifications/notifications.service.ts:60` (`markAsRead`), `api-keys/api-keys.service.ts:71` (`revoke`) e
`automation/tiktok-shop/tiktok-shop.service.ts:83` (reconexão do TikTok Shop, `update({ where: { id: existing.id } })`).

**Correções de fato frente ao briefing**:
- `ApiKeyRequestLog` guarda **só IP**, sem user-agent (o briefing dizia IP e user-agent). Os outros três guardam os dois.
- Os números de linha do briefing não batem com o arquivo: a contagem de cota está em `api-key.guard.ts:80-99` (o
  arquivo tem 108 linhas, não 183) e o `void record` em `api-key-audit.interceptor.ts:37` (o arquivo tem 39 linhas, não ~305).
- Achado adicional: a cota é por chave, não por usuário (acima).
- Há um `RequestLog` (`schema.prisma:689`, com `ipAddress` obrigatório e `userAgent`), mas nenhum código o escreve hoje; fica
  fora do job, com a nota de incluí-lo se ganhar um escritor.
- **Detecção de "novo dispositivo" depende do IP cru.** `auth.service.ts:539-556` (`isNewDeviceOrIp`) procura no
  `AuditLog` (`LOGIN`/`USER_CREATED`) um IP ou user-agent já visto; anonimizar cedo demais faria todo login parecer novo.
  Por isso o `AuditLog` tem prazo próprio e mais longo (ver `design.md`).
- A change `add-specs-for-untested-modules` deixou `markAsRead` expressamente de fora (era "só o campo `readAt`");
  esta change o inclui, pelo mesmo padrão. A spec `owned-resource-writes` não lista chave de API nem notificação, então
  esta change a **modifica** (`MODIFIED`) para listá-las.

## What Changes

- **Cota atômica por usuário em Redis**: `INCR` de `api-quota:<userId>:<AAAA-MM>` com expiração no fim do mês,
  semeado do banco quando a chave Redis não existe (um flush do Redis não zera a cota). Acima do limite, 403 (mensagem
  atual); Redis indisponível, 503 (nunca "sem limite"). O contador deixa de depender dos logs.
- **Escopos por chave**: enum `ApiKeyScope` (`PRODUCTS_READ`, `AFFILIATE_LINKS_READ`, `ANALYTICS_READ`) em
  `ApiKey.scopes`; `POST /api-keys` aceita `scopes` (omitido = todos, para não quebrar clientes atuais, como o
  `packages/mcp`); cada controller de `public-api` declara o escopo que exige, e rota sem escopo declarado é negada.
- **Limite de chaves ativas por usuário** (10), com contagem e criação na mesma transação sob bloqueio da linha do
  usuário; **`expiresAt` precisa ser futuro** (400 caso contrário).
- **Retenção de PII**: job diário (BullMQ, repetível) que **anula** `ip` e `userAgent` de `AffiliateLinkClick`,
  `ProductViewLog` e `ApiKeyRequestLog` com mais de `PII_RETENTION_DAYS` (padrão 90) e de `AuditLog` com mais de
  `AUDIT_LOG_PII_RETENTION_DAYS` (padrão 365). As linhas permanecem (contagens de cliques e auditoria seguem válidas);
  só o dado pessoal some. Em lotes, idempotente. Índice novo em `ProductViewLog(createdAt)`.
- **Escritas escopadas**: `markAsRead`, `revoke` e a reconexão do TikTok Shop passam a escrever por `updateOwned`.
- Fora de escopo: política de privacidade/aviso ao usuário (texto jurídico); anonimizar por truncamento de IP (decisão
  em `design.md`); limite de requisições por escopo; `RequestLog`; rotação automática de chaves; cota por endpoint.

## Capabilities

### New Capabilities
- `api-key-quota-and-scope`: cota mensal atômica por usuário, escopos por chave, limite de chaves e validade futura.
- `pii-retention`: IP e user-agent expiram por prazo configurável, sem apagar as linhas de auditoria e métricas.

### Modified Capabilities
- `owned-resource-writes`: a lista de recursos cobertos passa a incluir chave de API e notificação.

## Impact

- `packages/backend/src/modules/api-keys/` (`api-key.guard.ts`, `api-keys.service.ts`, `dto/create-api-key.dto.ts`, novo
  decorator de escopo, specs; `public-api.http.spec.ts` existente continua valendo, mas seus dublês precisam ganhar `scopes` na chave falsa e um Redis falso), e os três controllers
  públicos (`products/public-products.controller.ts`, `affiliate-links/public-affiliate-links.controller.ts`,
  `analytics/public-analytics.controller.ts`).
- `notifications/notifications.service.ts` e `automation/tiktok-shop/tiktok-shop.service.ts`.
- Novo módulo `retention` (job BullMQ) e uso do `shared/redis` (criado por `fix-telegram-link-binding`; se ainda não
  existir, criar com a mesma interface: um cliente `ioredis` único lido de `REDIS_URL`).
- `packages/backend/prisma/schema.prisma` e uma migration: enum `ApiKeyScope`, `ApiKey.scopes` com padrão igual a todos
  os escopos (chaves existentes preservam o acesso atual), e `@@index([createdAt])` em `ProductViewLog`.
- `packages/backend/src/config/env.schema.ts`: `PII_RETENTION_DAYS` e `AUDIT_LOG_PII_RETENTION_DAYS` (inteiros opcionais);
  `.env.example` do backend e `docs/ENVIRONMENT_VARIABLES.md`.
- Efeito visível: um login depois do prazo de retenção do `AuditLog` pode disparar o aviso de novo dispositivo uma vez.
- Coordenação: `fix-telegram-link-binding` (Redis compartilhado) e `harden-credential-crypto-and-config` (também mexe em
  `env.schema.ts` e nos exemplos de ambiente; aplicar uma depois da outra, sem conflito lógico).

## Coordenação com changes abertas (conferido em 2026-10-27)

- **`harden-public-endpoint-abuse` já planeja o job de retenção** (módulo `data-retention`, fila `data-retention`,
  `upsertJobScheduler`, `ANALYTICS_LOG_RETENTION_DAYS` padrão 90) para `ProductViewLog` e `AffiliateLinkClick`, e deixa
  `AuditLog`, `RequestLog` e `ApiKeyRequestLog` fora de escopo. Esta change **não cria um segundo job**: quem for aplicada
  primeiro cria o módulo; a outra o estende. Para as duas tabelas em comum, vale a variável e o padrão de
  `harden-public-endpoint-abuse`; esta change acrescenta `ApiKeyRequestLog` (prazo `PII_RETENTION_DAYS`, mesmo padrão 90)
  e `AuditLog` (`AUDIT_LOG_PII_RETENTION_DAYS`). Ao implementar, reconciliar para uma única variável de prazo dos logs
  de analytics (ou aceitar as duas documentadas) e manter uma só fila.
- **`shared/redis` é criado por mais de uma change** (`harden-two-factor`: `RedisModule` + `AttemptLimiterService` com
  `isBlocked`, `registerFailure`, `reset` e `claimOnce`; `harden-public-endpoint-abuse`: `RedisService.claimOnce`; e
  `fix-telegram-link-binding`). Esta change só precisa de `INCR`, `SET NX EX` e `GET`: usar o cliente do módulo que
  existir primeiro e acrescentar o que faltar, sem criar um segundo módulo no mesmo caminho.
- `enforce-account-deactivation` mexe no `ApiKeyGuard` e em `apiKey.updateMany` na desativação de conta: aplicar uma
  depois da outra, ambas editam `api-key.guard.ts`.
