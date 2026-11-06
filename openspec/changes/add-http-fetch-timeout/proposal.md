## Why

Um canal ou provedor externo que não responde trava a requisição HTTP e, quando a chamada acontece dentro de um job
BullMQ (publicação de post em `automation/`), trava o worker: o job estoura o tempo, o BullMQ reexecuta e o canal que
já havia recebido a publicação recebe de novo (post duplicado). Issue #59.

Evidência verificada agora em `packages/backend/src` (o levantamento original da issue, de antes da change
`make-sales-post-dispatch-retry-safe` ter sido aplicada em `develop`, contava 35 chamadas em 24 arquivos; os 11
publishers com I/O hoje passam todos por um único helper `safeFetch`, então a contagem atual é menor):

- **20 chamadas `fetch(` em 14 arquivos**, nenhuma com `AbortSignal.timeout` nem qualquer outro limite de tempo:
  - `automation/publishers/publisher-errors.ts:42` — `safeFetch`, o único ponto de `fetch` usado pelos 11 publishers
    com I/O (`telegram`, `discord`, `instagram`, `line`, `notion`, `postiz`, `vk`, `wechat`, `weibo`, `whatsapp`, `x`;
    `saas-feed` e `tiktok-shop.publisher.ts` não fazem I/O).
  - `automation/tiktok-shop/tiktok-shop.service.ts:114,156,209`.
  - `discord-bot/infrastructure/discord-rest.client.ts:55`.
  - `marketplace/awin/awin-link-builder.service.ts:44`.
  - `marketplace/providers/aliexpress.provider.ts:151`, `ebay.provider.ts:63,104`, `etsy.provider.ts:60`,
    `jd-union.provider.ts:154`, `mercado-livre.provider.ts:59,86`, `rakuten.provider.ts:72`, `shopee.provider.ts:109`.
  - `payments/providers/mercadopago.provider.ts:141,158`.
  - `social-connections/social-connections.service.ts:181,201`.
  - `telegram-bot/telegram-api.client.ts:29`.
- O único timeout em `src` continua sendo o ping do Redis em `health/health.service.ts:49` (cliente `ioredis`
  isolado, sem relação com `fetch`).

Quem sente: qualquer usuário com automação de posts (canal lento duplica publicação) e qualquer fluxo que dependa de
uma dessas chamadas travando a resposta HTTP (sincronização de marketplace, teste de conexão de canal, geração de
link do TikTok Shop).

## What Changes

- Novo helper único `fetchWithTimeout` em `packages/backend/src/modules/shared/http/fetch-with-timeout.ts`, que
  envolve o `fetch` nativo com `AbortSignal.timeout(timeoutMs)` (combinado, via `AbortSignal.any`, com um
  `init.signal` do chamador, se houver). O valor padrão do timeout vem de `HTTP_FETCH_TIMEOUT_MS`, lido uma única vez
  no bootstrap (`main.ts`) via `ConfigService` — nunca `process.env` direto — e guardado no módulo do helper (mesmo
  padrão já usado por `applyTrustProxy`/`TRUST_PROXY_HOPS`).
- Nova variável de ambiente `HTTP_FETCH_TIMEOUT_MS` (número inteiro, 1000–60000, padrão `15000`) declarada em
  `config/env.schema.ts`, documentada em `packages/backend/.env.example` e em `docs/ENVIRONMENT_VARIABLES.md`.
- As 20 chamadas `fetch(` listadas acima passam a chamar `fetchWithTimeout(...)` com os mesmos argumentos — troca
  mecânica de call site, sem reescrever a lógica de nenhum arquivo. Em particular, `publisher-errors.ts:42` é o
  **único** arquivo de publisher tocado: como os 11 publishers já chamam `safeFetch`, a troca ali propaga o timeout
  para todos eles sem editar nenhum `*.publisher.ts`.
- Um cenário novo no contrato compartilhado de publishers (`src/__mocks__/publisher-contract.ts`,
  `describePublisherContract`) prova que uma requisição que nunca responde é abortada e vira
  `{ success: false, retryable: true, errorMessage }` — nunca uma exceção não tratada — para os 11 publishers de uma
  vez, reaproveitando a infraestrutura de teste que já existe (ela já cobre "erro de rede vira falha transitória";
  este é o mesmo caminho, só que via timeout em vez de rejeição imediata). `safeFetch` já tem `try/catch` que devolve
  `null` em qualquer erro (inclusive abort), então nenhuma mudança de código é necessária nos publishers para esse
  comportamento — só a troca de call site do item anterior.
- Um spec dedicado do helper (`fetch-with-timeout.spec.ts`) prova o abort com `jest.useFakeTimers()` e `fetch`
  mockado com uma Promise que nunca resolve, e prova a combinação com um `AbortSignal` externo.

**Fora de escopo** (igual ao registrado na issue #59):
- Política de retry (BullMQ `attempts`/`backoff`) — issue própria (`make-sales-post-dispatch-retry-safe` já cobre
  retry/dedupe de publishers e dispatch).
- Mudar o tratamento de erro das 9 chamadas fora de `safeFetch` (marketplace, Mercado Pago, TikTok Shop, clients de
  Telegram/Discord bot, teste de conexão de `social-connections`) além de aplicar o helper: hoje algumas dessas
  chamadas já têm `try/catch` (ex. `social-connections.service.ts`, que já envolve `testTelegram`/`testDiscord` num
  `try/catch` externo) e outras deixam a exceção subir para o `ExceptionFilter` do Nest (ex. `tiktok-shop.service.ts`,
  chamado direto de um controller, não de um worker BullMQ). O timeout apenas limita quanto tempo a chamada pode
  levar antes de falhar; quem já trata erro continua tratando do mesmo jeito, quem deixava subir continua deixando
  subir (só que limitado no tempo).
- Política de bloqueio de destino (SSRF/egress allowlisting) — coberta por `block-ssrf-in-channel-integrations` (ver
  `design.md`, seção de coordenação).
- Tornar `HTTP_FETCH_TIMEOUT_MS` configurável por canal/provedor (o parâmetro `timeoutMs` do helper permite isso no
  futuro, mas nenhum call site desta change passa um valor diferente do padrão).

## Capabilities

### New Capabilities
- `http-fetch-timeout`: toda chamada `fetch` de saída do backend passa por um helper único que aplica um tempo
  limite configurável, e o caminho dos publishers trata o estouro do tempo como falha transitória sem lançar.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de HTTP de saída (a mais próxima, `outbound-http-egress`, existe só
     como proposta ainda não aplicada em `block-ssrf-in-channel-integrations`, com escopo de segurança, não de
     timeout genérico — ver design.md) -->

## Impact

- Novo: `packages/backend/src/modules/shared/http/fetch-with-timeout.ts` e `fetch-with-timeout.spec.ts`.
- `packages/backend/src/config/env.schema.ts` (`HTTP_FETCH_TIMEOUT_MS`), `packages/backend/.env.example`,
  `docs/ENVIRONMENT_VARIABLES.md`.
- `packages/backend/src/main.ts` (uma linha no bootstrap, ao lado da leitura de `TRUST_PROXY_HOPS`).
- `packages/backend/src/modules/automation/publishers/publisher-errors.ts` (1 linha) e
  `packages/backend/src/__mocks__/publisher-contract.ts` (1 cenário novo, cobre os 11 publishers).
- 13 arquivos com troca mecânica de `fetch(` por `fetchWithTimeout(`: `automation/tiktok-shop/tiktok-shop.service.ts`,
  `discord-bot/infrastructure/discord-rest.client.ts`, `marketplace/awin/awin-link-builder.service.ts`,
  `marketplace/providers/{aliexpress,ebay,etsy,jd-union,mercado-livre,rakuten,shopee}.provider.ts`,
  `payments/providers/mercadopago.provider.ts`, `social-connections/social-connections.service.ts`,
  `telegram-bot/telegram-api.client.ts`.
- Sem migração de banco, sem rota nova, sem mudança de contrato público (a resposta de cada chamada continua igual
  quando o destino responde dentro do tempo).
- **Coordenação com `fix/automation-dispatch-reliability`** (change `make-sales-post-dispatch-retry-safe`, em
  andamento em paralelo no worktree `wt-automation-dispatch-hardening`, mexendo em `publishers/*.ts` e
  `sales-posts.service.ts` por retry/dedupe): esta change toca só a linha 42 de `publisher-errors.ts` e nenhum
  `*.publisher.ts`, `sales-posts.service.ts` ou `campaigns.service.ts` — risco de conflito de merge mínimo por
  desenho, não por acaso. Ver `design.md` para o detalhe e para a coordenação (sem conflito de código, mas com
  sobreposição futura) com `block-ssrf-in-channel-integrations`.
