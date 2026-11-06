## ADDED Requirements

### Requirement: Enfileirar um disparo é idempotente por post
`SalesPostDispatchQueueService.enqueue` SHALL adicionar o job com um `jobId` determinístico derivado só do
`salesPostId` (ex.: `sales-post-dispatch:<salesPostId>`). Chamar `enqueue` duas vezes para o mesmo `salesPostId`
enquanto o primeiro job ainda está ativo ou esperando SHALL resultar em um único job processado pelo BullMQ.

#### Scenario: Enqueue duplicado não cria dois jobs
- **WHEN** `enqueue(salesPostId)` é chamado duas vezes para o mesmo post antes do primeiro job terminar
- **THEN** a fila tem um único job pendente/ativo para esse post (o segundo `add` é um no-op do BullMQ pelo mesmo
  `jobId`)

### Requirement: Dispatch nunca processa um post fora de SCHEDULED
`SalesPostsService.dispatch` SHALL retornar sem publicar e sem gravar nenhum alvo quando o `status` do post lido não
for `SCHEDULED` (post ainda `DRAFT`, ou já `CANCELED`/`SENT`/`FAILED` de uma execução anterior). Um alvo `CANCELED`
SHALL NOT ser lido nem ter `publish` chamado para ele em nenhuma circunstância.

#### Scenario: Dispatch chamado para um post cancelado
- **WHEN** `dispatch` é chamado com o id de um post que já está `CANCELED` (ex.: job antigo que sobrou na fila)
- **THEN** nenhum `publish` é chamado, nenhum alvo é gravado, e o método retorna sem lançar

#### Scenario: Dispatch chamado para um post ainda em rascunho
- **WHEN** `dispatch` é chamado com o id de um post `DRAFT` (nunca aprovado)
- **THEN** nenhum `publish` é chamado e o método retorna sem gravar nada

### Requirement: Dispatch reivindica cada alvo antes de publicar nele
Antes de chamar `publish` para um alvo, `dispatch` SHALL reivindicá-lo com um `updateMany` condicionado a
`status: 'SCHEDULED'` e a `claimedAt` nulo ou expirado (mais velho que o TTL de claim), gravando `claimedAt` com o
instante atual; SHALL processar o alvo só quando esse `updateMany` afetar exatamente 1 linha. Ao gravar o resultado
do alvo (sucesso, falha permanente, ou falha transitória que volta a `SCHEDULED` para retry), `dispatch` SHALL
limpar `claimedAt` de volta a nulo na mesma transação.

#### Scenario: Dois dispatch concorrentes do mesmo post
- **WHEN** dois disparos do mesmo `salesPostId` rodam concorrentemente (dois workers, ou dois jobs que escaparam da
  dedupe de `enqueue`)
- **THEN** cada alvo tem `publish` chamado no máximo uma vez entre as duas execuções — a que perde o claim de um
  alvo não chama `publish` para ele

#### Scenario: Claim expirado por worker morto é reivindicado de novo
- **WHEN** um alvo tem `claimedAt` mais velho que o TTL de claim (worker anterior morreu no meio do `publish`, sem
  limpar `claimedAt`) e o status continua `SCHEDULED`
- **THEN** uma nova execução de `dispatch` consegue reivindicar esse alvo (`updateMany` afeta 1 linha) e chama
  `publish` para ele

#### Scenario: Alvo já reivindicado por outra execução não é processado de novo
- **WHEN** um alvo tem `claimedAt` recente (dentro do TTL) e `status: 'SCHEDULED'`
- **THEN** uma segunda execução concorrente de `dispatch` não consegue reivindicá-lo (`updateMany` afeta 0 linhas) e
  não chama `publish` para ele

### Requirement: Dispatch processa alvos em lotes com teto de concorrência
`dispatch` SHALL chamar `publish` em grupos de tamanho fixo (nunca todos os alvos reivindicados de uma vez via um
único `Promise.all` sem teto). O resultado gravado por alvo (sucesso/falha/retryable) SHALL ser o mesmo
independentemente do agrupamento.

#### Scenario: Post com mais alvos que o tamanho do lote
- **WHEN** um post tem mais alvos reivindicados do que o tamanho de lote configurado
- **THEN** `publish` é chamado em grupos sucessivos (nunca todos simultaneamente) e todos os alvos terminam com o
  resultado que seu publisher mockado devolveu

### Requirement: Discord nunca notifica menções amplas a partir do texto da oferta
`DiscordPublisher.publish` SHALL incluir `allowed_mentions: { parse: [] }` no corpo enviado ao webhook, para que
`@everyone`, `@here` ou menção de role presente no texto da oferta nunca dispare notificação a ninguém no canal.

#### Scenario: Mensagem com @everyone no texto
- **WHEN** `payload.message` contém `@everyone` ou `@here`
- **THEN** o corpo enviado ao webhook do Discord inclui `allowed_mentions: { parse: [] }`, e o teste confere que o
  payload JSON enviado tem esse campo
