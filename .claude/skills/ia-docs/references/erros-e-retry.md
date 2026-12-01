# Erros, retry e timeout (lido em 2026-11-30)

`D` = https://platform.claude.com/docs/en . Fontes: D/api/errors, D/api/handle-errors, D/cli-sdks-libraries/sdks/typescript,
e o pacote instalado `packages/backend/node_modules/@anthropic-ai/sdk` 0.137.0 (`core/error.d.ts`, `client.d.ts`, `CHANGELOG.md`).

## Códigos HTTP (D/api/errors)
| HTTP | `error.type` | Notas |
|---|---|---|
| 400 | invalid_request_error | formato ou conteúdo; também teto de gasto definido por você |
| 401 | authentication_error | chave malformada, revogada ou expirada |
| 402 | billing_error | pagamento |
| 403 | permission_error | chave sem acesso |
| 404 | not_found_error | |
| 409 | conflict_error | conflito de estado; pode repetir após resolver |
| 413 | request_too_large | limite de bytes por endpoint |
| 429 | rate_limit_error | taxa, rampa ou teto mensal (ver custo-cache-limites.md) |
| 500 | api_error | retentar só se `x-should-retry` não for `false` |
| 504 | timeout_error | também pode vir com outro status se o tempo acabar antes da resposta |
| 529 | overloaded_error | sobrecarga geral temporária |
Um 503 com `overloaded_error` conta como 5xx, não como 529. Corpo: `{type:"error", error:{type,message}, request_id}`.
Todo retorno traz o cabeçalho `request-id` (`req_...`): registre-o e passe ao suporte.

## Retry
- SDK retenta 2 vezes (3 tentativas) em erro de conexão, timeout e HTTP 408, 409, 429 e 5xx. Segue `x-should-retry` quando existe;
  espera `retry-after` quando existe, senão recuo exponencial de 0,5 a 8 s. Mude com `maxRetries` (cliente ou por chamada);
  `0` desliga. Confirmado no 0.137.0: `maxRetries ?? 2` em `client.js`.
- Erro dentro de stream (depois do 200): o SDK não retenta. Chega como `APIError` com status 200 ou ausente; leia `err.type`
  (por exemplo `overloaded_error`). Conexão cortada no meio não gera evento de erro.
- Sem SDK: siga `x-should-retry` e `retry-after`, com recuo e limite de tentativas.
- 429 do teto mensal não tem `retry-after`; retentar falha até o reset. Não faça laço.
- Cada tentativa é cobrada se chegou a gerar tokens; por isso o SIL usa `maxRetries: 0`.

## Timeout (SDK TypeScript)
- Padrão 10 minutos (`DEFAULT_TIMEOUT = 600000` no 0.137.0). Sem stream e com `max_tokens` grande, o padrão sobe até 60 min pela
  fórmula `60*60*max_tokens/128000`. `timeout` em ms no cliente ou por chamada; estouro lança `APIConnectionTimeoutError`
  (e é retentado, salvo `maxRetries: 0`).
- Para chamadas curtas e síncronas como a do SIL, `timeout` de 20 s é escolha do projeto, não da doc.

## Classes no SDK 0.137.0 (conferido no `.d.ts`)
- Existem como estáticas: `Anthropic.APIError`, `APIConnectionError`, `APIConnectionTimeoutError`, `APIUserAbortError`,
  `BadRequestError`, `AuthenticationError`, `PermissionDeniedError`, `NotFoundError`, `ConflictError`,
  `UnprocessableEntityError`, `RateLimitError`, `InternalServerError`.
- `APIError` expõe `status`, `headers`, `error`, `requestID`, `workspaceID` e `type` (o `error.type`).
- Não existem como classe estática: `OverloadedError` (só tipo), `GatewayTimeoutError`, `EnforcedSpendLimitReachedError`.
  A doc atual (SDK 1.x) mostra `Anthropic.EnforcedSpendLimitReachedError` e `err.apiMessage`/`err.errorCode`: não copie
  esses trechos para o 0.137. No 0.137 use `err instanceof Anthropic.RateLimitError` e compare `err.type` e `err.status`.
- `APIUserAbortError` e `AnthropicError` (falha do próprio SDK) não são pegos por quem testa só 4xx/5xx.
- Ordem do `catch`: classe estreita antes da larga (`RateLimitError` antes de `APIError`).

## Padrão para o SIL
- Logar `err.name`, `err.status`, `err.type` e `err.requestID`, nunca `err.message` (pode ecoar parte do corpo) nem o prompt.
- 429, 529 e 5xx: falha rápida e mensagem genérica ao usuário; sem retry dentro do pedido do usuário. Retry só em job de fila com
  recuo e idempotência.
- 401, 403 e 402 são problema de operação (chave, plano, cobrança): alertar a equipe, não o usuário.

## Não verificado
- D/build-with-claude/streaming#error-recovery (continuar resposta interrompida) não lida.
- Lista completa de `error_code` (D/api/$shared ErrorDetails).
- Se o 0.137.0 já tem `workspaceID` preenchido em respostas reais (só o tipo foi visto).
- Nomes exatos de erros novos que a doc cita para o SDK 1.x e que o 0.137 trataria como `APIError` genérico.
