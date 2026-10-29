# Proposal

## Why

Issue #224. Hoje nenhum erro passa por um filtro de exceções: o Nest responde ele mesmo. Tudo abaixo foi conferido
lendo o código (paths a partir de `packages/backend/`); o que depende do comportamento interno do Nest está marcado
"a confirmar" e vira o primeiro teste da change.

**Estado atual (conferido):**

- `grep -rnE "useGlobalFilters|APP_FILTER|@Catch\(|ExceptionFilter" src` não retorna nada. `src/main.ts` registra
  `ValidationPipe` global (`whitelist`, `transform`, `forbidNonWhitelisted`), `helmet`, `cookie-parser` e CORS;
  `src/app.module.ts` registra `JwtAuthGuard` e `ThrottlerGuard` como `APP_GUARD` (linhas 109-120) e nenhum filtro.
- Erros nos services: a grande maioria é `HttpException` do Nest (`NotFoundException`, `ForbiddenException`,
  `BadRequestException`, `ConflictException`, `UnauthorizedException`, `ServiceUnavailableException`...). `throw new
  Error` cru só existe fora do caminho de requisição: `config/env.schema.ts:86` e `marketplace-provider.registry.ts:58,66`
  (rodam no boot) e `awin-link-builder.service.ts:95` (dentro de um `try`). Ou seja, o que vira 500 hoje é o erro que
  ninguém lança de propósito: `PrismaClientKnownRequestError` e falha inesperada de código/serviço externo.
- Prisma: só um service reconhece código do Prisma, `campaigns/campaigns.service.ts:21-28` (`isUniqueConstraintViolation`,
  `P2002`, usado em `:222` para idempotência por `jobId`). `grep` por `P20\d\d` fora de `*.spec.ts` não acha mais nada.
  Mas há padrões "ler e depois escrever" que abrem janela de corrida e produzem `P2025` e `P2003`: `categories.service.ts:62-76`
  (`findUnique` + conta produtos + `delete`), `categories.service.ts:55` (`assertExists` + `update`), `feedback.service.ts:125,202`,
  `products.service.ts:226`, `social-connections.service.ts:141` (`delete({ where: { id } })`). São 33 chamadas
  `.update({`/`.delete({` em 17 services.
- `try/catch` em controller: **nenhum** (`grep catch` em `*.controller.ts` não retorna nada). A frase da issue "cada
  controller acaba criando seu próprio try/catch" é um risco, não o estado atual; o critério da issue ("nenhum `try/catch`
  novo nos controllers") se mantém e a lista dos existentes que fazem a mesma tradução é: nenhum em controller; em service,
  só `campaigns.service.ts:222` (idempotência, não tradução, fica).
- Id de requisição e log estruturado: **não existem**. Sem `pino`/`winston`/`nestjs-pino`/`AsyncLocalStorage`/`randomUUID`
  em `src` nem no `package.json`. O log é o `Logger` padrão do Nest (13 arquivos com `console.*`/`new Logger`, texto puro).
  Atenção: `payments/payments.controller.ts:57` lê o header `x-request-id` que o **Mercado Pago** envia (entra no manifesto
  da assinatura do webhook); esse header é de terceiro, então o id desta change é sempre gerado no servidor, nunca copiado
  do cabeçalho de entrada.
- Corpo de erro e quem consome: `packages/frontend/src/lib/errors.ts` (`getApiErrorMessage`) lê só
  `error.response.data.message`, como `string` ou `string[]` (usa o primeiro item), e mostra o texto ao usuário.
  `packages/frontend/src/lib/api.ts` só olha `response.status === 401` (redireciona ao login, exceto `/auth/me`).
  O corpo das exceções nativas do Nest é `{ statusCode, message, error }` (`HttpException.createBody` em
  `packages/backend/node_modules/@nestjs/common/exceptions/http.exception.js:91-105`); o da issue, `{ statusCode, message }`, vale para
  o 500 do erro desconhecido. **A confirmar com teste:** que o corpo do 500 padrão do Nest para erro desconhecido é
  `{ statusCode: 500, message: 'Internal server error' }` e que `PrismaClientKnownRequestError` sem filtro vira esse 500.

**Quem sente:** o usuário recebe "Internal server error" (em inglês, mostrado pelo `getApiErrorMessage`) em vez de
"já existe"/"não encontrado"; quem opera não tem id para achar a linha de log de um erro reportado; e cada novo
`PrismaClientKnownRequestError` previsível vira bug de 500.

## What Changes

- **Um filtro global único** (`@Catch()`), registrado por `APP_FILTER` em `app.module.ts` (mesmo lugar e padrão dos
  guards globais), em `shared/errors/`. Só atua em contexto HTTP; processadores BullMQ e o polling do Telegram não passam
  por ele.
- **`HttpException` preservada:** mesmo status e mesmo corpo de hoje (`exception.getResponse()` sem reescrever), inclusive
  o 400 do `ValidationPipe` com a lista de mensagens e o 429 do throttler.
- **Prisma traduzido, sem o texto do Prisma:** `P2002` -> 409, `P2025` -> 404, mais `P2003` -> 409 (justificativa e
  `P2014` descartado em `design.md`). Qualquer outro código do Prisma, `PrismaClientValidationError` e erro de conexão
  continuam 500 genérico.
- **Erro desconhecido -> 500 genérico**, corpo `{ statusCode, message }`, sem stack, SQL, token, nem corpo de API externa.
- **Log no servidor** com id de requisição gerado no servidor (`X-Request-Id` na resposta, nunca no corpo), método, rota
  (template, sem query string), status, classe e código do erro, mensagem e stack passadas por redação; sem corpo, cabeçalho,
  query, IP, cookie nem e-mail.
- **Não muda:** corpo e status dos erros de domínio (404 para recurso de outro usuário de `shared/prisma/owned-write.ts`,
  403/409 da change `enforce-role-hierarchy-isolation`, #221), status dos webhooks (MP 401/400, Discord e Telegram 403),
  frontend.
- **Fora de escopo:** reescrever mensagens de domínio; request id para todo o tráfego (middleware) e log estruturado
  (pino); gravar no `AuditLog` (ver `design.md`); `exposedHeaders` de CORS para o frontend ler `X-Request-Id`; mensagem de
  `social-connections.service.ts:25` que repassa `testResult.error` num 400 (é `HttpException`, fica como está; seguir em
  change/issue própria, afeta `block-ssrf-in-channel-integrations`); trocar os `catch` de provider/publisher.

## Relação com outras changes (apontar, não editar)

Nenhuma delas cria filtro, id de requisição ou mapeamento global (conferido por `grep` em `openspec/changes`).

- `fix-feedback-integrity`: planeja o helper `shared/prisma/is-unique-violation.ts` e `P2002` -> 403 **dentro** do service.
  O service captura antes; o filtro é só a rede de segurança. Se o helper já existir quando esta change for aplicada, o
  filtro o reutiliza em vez de criar um segundo detector de `P2002`.
- `harden-auth-input-policy`: trata `P2002` do registro dentro de `AuthService.register` (resposta única). Idem: o service
  vence, o filtro não é alcançado.
- `fix-payment-webhook-idempotency`: o `P2002` do `WebhookEvent` vira `duplicate: true` com 200 dentro da transação do
  service. Fica como está. Um `P2002` que escapasse hoje seria 500 e passaria a 409: ambos não-2xx, então o Mercado Pago
  repete igual.
- `enforce-role-hierarchy-isolation` (#221): os 403/404/409 dela são `HttpException` e passam intactos; há cenário de
  regressão aqui.
- `harden-credential-crypto-and-config` e `fix-smtp-env-config`: mexem em cifra e `MailService`; o filtro só impede que o
  texto de erro delas chegue ao cliente em 500. Sem conflito de arquivo (`app.module.ts` é compartilhado: só acrescentar
  um provider).
- `split-auth-service`: move código do `AuthService`; não toca controller nem `app.module.ts`. Sem conflito.
- `harden-public-endpoint-abuse` / `fix-client-ip-trust-proxy`: o IP **não** entra no log do filtro, então não dependem
  dele.

## Capabilities

### New Capabilities
- `global-error-handling`: tradução única de erros para HTTP (`HttpException`, Prisma, desconhecido), corpo estável para o
  frontend e log do detalhe com id de requisição e sem dado sensível.

### Modified Capabilities
(nenhuma; as quatro specs existentes não tratam de erros)

## Impact

- **Backend:** novos `src/modules/shared/errors/all-exceptions.filter.ts`, `redact-sensitive.ts` e seus `*.spec.ts`;
  `src/app.module.ts` (um `APP_FILTER`); uma linha em `packages/backend/CLAUDE.md` (Global setup). Nenhum controller muda.
- **Banco / migrations:** nenhuma. **Env:** nenhuma. **Frontend:** nenhuma mudança (o contrato `message` é mantido).
- **Docs:** `docs/` não muda.
