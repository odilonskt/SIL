## ADDED Requirements

### Requirement: Publishers nunca lançam
Todo publisher com I/O (`telegram`, `discord`, `whatsapp`, `x`, `instagram`, `line`, `notion`, `postiz`, `vk`, `wechat`, `weibo`) SHALL devolver `{ success: false, errorMessage }` em vez de lançar, para erro de rede, credencial que não é JSON válido e resposta não-JSON. O `errorMessage` SHALL ser um texto fixo, sem corpo de resposta nem `error.message` de terceiros.

#### Scenario: Erro de rede
- **WHEN** `fetch` rejeita (ex.: `TypeError: fetch failed`) dentro de `publish` de qualquer um dos 11 publishers
- **THEN** `publish` resolve com `success: false` e não lança

#### Scenario: Credencial com JSON inválido
- **WHEN** `publish` recebe `credential = "nao-e-json"`
- **THEN** resolve com `{ success: false }` sem `retryable: true`, e `fetch` não é chamado

#### Scenario: Resposta que não é JSON
- **WHEN** o `fetch` devolve um corpo que `response.json()` não consegue ler (HTML ou vazio)
- **THEN** `publish` resolve com `success` coerente com `response.ok` e não lança

#### Scenario: Cada publisher tem spec
- **WHEN** se roda `yarn --cwd packages/backend test --testPathPattern=publishers`
- **THEN** existe um `*.publisher.spec.ts` para cada um dos 11 publishers, cobrindo rede, credencial inválida e resposta não-JSON

### Requirement: Publishers classificam a falha como transitória ou permanente
`SocialPublishResult` SHALL ter `retryable?: boolean`. Um publisher SHALL devolver `retryable: true` para erro de rede, HTTP `429` e `5xx`, e SHALL NOT devolver `retryable: true` para credencial inválida nem para os demais `4xx`.

#### Scenario: Erro de rede é transitório
- **WHEN** `fetch` rejeita dentro de `publish`
- **THEN** o resultado é `{ success: false, retryable: true }`

#### Scenario: Status HTTP transitório
- **WHEN** o `fetch` devolve `429` ou `503`
- **THEN** o resultado é `{ success: false, retryable: true }`

#### Scenario: Status HTTP permanente
- **WHEN** o `fetch` devolve `400`, `401` ou `403`
- **THEN** o resultado é `{ success: false }` com `retryable` diferente de `true`

### Requirement: O dispatch isola e salva o resultado de cada alvo
`SalesPostsService.dispatch` SHALL tratar cada alvo com `try/catch` (equivalente a `Promise.allSettled`): `decrypt` que falha ou `publish` que lança SHALL virar falha permanente (`FAILED`) daquele alvo, e o resultado de todos os alvos SHALL ser gravado mesmo que um canal lance. Conexão desativada SHALL continuar falhando com "Canal desativado" (permanente).

#### Scenario: Um canal lança e outro publicou
- **WHEN** o post tem os alvos A e B, `publish` de A resolve `{ success: true }` e `decrypt` de B lança
- **THEN** o alvo A é gravado como `SENT` com `sentAt`, o alvo B como `FAILED`, e `dispatch` não rejeita por causa do throw

#### Scenario: Escopo e limites preservados
- **WHEN** o dispatch grava os alvos
- **THEN** as escritas continuam restritas ao `salesPostId` do job, e nenhuma consulta nova a `Plan` ou `Subscription` é feita (limites seguem em `PlanAccessService`)

### Requirement: Só falha transitória é retentada, e só nos alvos pendentes
`dispatch` SHALL processar apenas alvos `SCHEDULED`. Com tentativas restantes, um alvo `retryable: true` SHALL permanecer `SCHEDULED` com `errorMessage`, o post SHALL permanecer `SCHEDULED`, e `dispatch` SHALL lançar `RetryableDispatchError` depois de gravar, para o BullMQ retentar. Falha sem `retryable` SHALL gravar o alvo como `FAILED` sem lançar.

#### Scenario: Retry reenvia só o alvo pendente
- **WHEN** na tentativa 1 o alvo A é `SENT` e o alvo B recebe `503`, e a tentativa 2 executa
- **THEN** a tentativa 1 lança `RetryableDispatchError` com B `SCHEDULED`, e a tentativa 2 chama `publish` só para B (nunca para A)

#### Scenario: Falha permanente não é retentada
- **WHEN** o único alvo devolve `{ success: false }` por `401`
- **THEN** o alvo e o post ficam `FAILED`, `dispatch` resolve sem lançar, e `publish` foi chamado uma vez

#### Scenario: Retry recupera o post
- **WHEN** a tentativa 1 deixa o alvo B `SCHEDULED` por `429` e a tentativa 2 publica B com sucesso
- **THEN** o alvo B fica `SENT`, o post fica `SENT` e a tentativa 2 não lança

### Requirement: A última tentativa fecha o post como falho
O `SalesPostDispatchProcessor` SHALL informar a `dispatch` se a execução é a última tentativa do job (`attemptsMade + 1 >= opts.attempts`). Com `isLastAttempt`, alvos ainda transitórios SHALL ser gravados como `FAILED`, o post SHALL fechar em `FAILED` e `dispatch` SHALL lançar `RetryableDispatchError`.

#### Scenario: Tentativas esgotadas
- **WHEN** `dispatch` roda com `isLastAttempt = true` e o alvo B ainda recebe `503`
- **THEN** B e o post ficam `FAILED` e `dispatch` lança `RetryableDispatchError`

#### Scenario: Processor informa a última tentativa
- **WHEN** o `SalesPostDispatchProcessor` processa um job com `opts.attempts = 3`
- **THEN** com `attemptsMade = 2` chama `dispatch` com `isLastAttempt = true`, e com `attemptsMade = 0` chama com `false`

### Requirement: runOnce retoma um post deduped que ainda está SCHEDULED
Em `CampaignsService.runOnce`, quando o `P2002` indicar que o par (campanha, `jobId`) já tem post `SCHEDULED` (buscado com `userId`, `campaignId` e `jobId`) numa campanha que não é `SEMI_AUTOMATIC`, `runOnce` SHALL publicar com a mensagem do post existente e fechar o status do post e do alvo como na execução normal. Post em qualquer outro estado SHALL ser devolvido com `deduped: true` sem publicar.

#### Scenario: Retry de job com post ainda SCHEDULED
- **WHEN** `runOnce('user-1', 'camp-1', 'job-1')` recebe `P2002` e o post existente está `SCHEDULED`
- **THEN** `publish` é chamado uma vez com a mensagem do post existente e o post termina `SENT` (ou `FAILED` se o publisher falhar)

#### Scenario: Retry de job com post já finalizado
- **WHEN** o `P2002` aponta para um post `SENT` ou `FAILED`
- **THEN** o retorno tem `deduped: true` e `publisherRegistry.resolve` não é chamado

#### Scenario: Post existente de outro usuário
- **WHEN** o `P2002` ocorre mas nenhum post tem esse `campaignId`, `jobId` e `userId`
- **THEN** o erro original é relançado e nada é publicado

### Requirement: runOnce não deixa o post preso em SCHEDULED por erro de envio
`decrypt` e `publish` em `runOnce` SHALL ser protegidos: um erro lançado SHALL ser tratado como falha do envio, marcando post e alvo como `FAILED` e gravando a auditoria `AUTOMATION_FAILED`, em vez de deixar o post `SCHEDULED`.

#### Scenario: Erro de decrypt em runOnce
- **WHEN** `credentialCrypto.decrypt` lança durante um `runOnce` automático
- **THEN** o post e o alvo ficam `FAILED`, a auditoria `AUTOMATION_FAILED` é gravada e o post não fica `SCHEDULED`
