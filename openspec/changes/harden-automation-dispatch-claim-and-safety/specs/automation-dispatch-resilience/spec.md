## ADDED Requirements

### Requirement: A API fecha de forma graciosa no SIGTERM
`main.ts` SHALL chamar `app.enableShutdownHooks()`, para que os workers do BullMQ e a conexão do Prisma recebam o
sinal de desligamento e terminem o processamento em curso antes do processo morrer.

#### Scenario: Processo recebe SIGTERM
- **WHEN** o processo recebe `SIGTERM` com um worker processando um job
- **THEN** os `onModuleDestroy`/lifecycle hooks do Nest (BullMQ, Prisma) são chamados antes do processo encerrar

### Requirement: Falha ao enfileirar nunca deixa um post SCHEDULED sem job
Quando `dispatchQueue.enqueue` lançar (Redis indisponível) dentro de `SalesPostsService.create` ou `.approve`, o
método SHALL marcar o post e seus alvos como `FAILED` (com uma mensagem de erro clara) na mesma operação, e SHALL
devolver um erro claro ao chamador (ex.: 503) em vez de deixar o post `SCHEDULED` sem nenhum job associado.

#### Scenario: Enqueue falha na criação
- **WHEN** `dispatchQueue.enqueue` lança durante `SalesPostsService.create`
- **THEN** o post criado é marcado `FAILED` (não fica `SCHEDULED`) e a chamada devolve um erro claro

#### Scenario: Enqueue falha na aprovação
- **WHEN** `dispatchQueue.enqueue` lança durante `SalesPostsService.approve`
- **THEN** o post e seus alvos terminam `FAILED` (não ficam `SCHEDULED`) e a chamada devolve um erro claro

### Requirement: Um sweeper reenfileira posts SCHEDULED órfãos de forma idempotente
Um job repetível SHALL rodar periodicamente e reenfileirar (via `dispatchQueue.enqueue`, que é idempotente por
`jobId`) todo `SalesPost` com `status: 'SCHEDULED'` criado há mais de `SALES_POST_SWEEP_AFTER_MINUTES`. Rodar o
sweeper mais de uma vez sobre o mesmo conjunto de posts SHALL NOT criar jobs duplicados nem publicar um alvo que já
está `SENT`.

#### Scenario: Post SCHEDULED sem job ativo
- **WHEN** existe um `SalesPost` `SCHEDULED` criado há mais de `SALES_POST_SWEEP_AFTER_MINUTES` (ex.: o job original
  se perdeu numa queda de Redis)
- **THEN** o sweeper chama `dispatchQueue.enqueue` para esse post

#### Scenario: Sweeper rodando duas vezes não duplica
- **WHEN** o sweeper roda duas vezes seguidas sobre o mesmo post `SCHEDULED` órfão, antes do job processar
- **THEN** a fila continua com um único job pendente para esse post (dedupe por `jobId`)

#### Scenario: Post recente não é varrido
- **WHEN** um `SalesPost` `SCHEDULED` foi criado há menos de `SALES_POST_SWEEP_AFTER_MINUTES`
- **THEN** o sweeper não o reenfileira (o job original ainda tem tempo de rodar normalmente)
