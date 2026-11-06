## ADDED Requirements

### Requirement: Falha final de job é logada sem vazar segredo
`SalesPostDispatchProcessor` e `CampaignRunProcessor` SHALL implementar `@OnWorkerEvent('failed')`, logando
`correlationId` (o `job.id`), `salesPostId`/`campaignId` e `attemptsMade`. O handler SHALL NOT logar `error.message`
nem qualquer campo de `job.data` além do id — mesmo que o erro capturado tenha uma mensagem com um segredo embutido.

#### Scenario: Job falha depois de esgotar as tentativas
- **WHEN** um job de `sales-post-dispatch` ou de `campaign-runs` falha e não resta mais tentativa
- **THEN** o handler `@OnWorkerEvent('failed')` loga `correlationId`, o id da entidade e `attemptsMade`

#### Scenario: Erro com um segredo na mensagem não vaza no log
- **WHEN** o erro capturado por `@OnWorkerEvent('failed')` tem uma mensagem que contém um token (ex.:
  `"bot123456:ABC-token"`)
- **THEN** nenhuma linha logada pelo handler contém esse token

### Requirement: Dispatch loga uma linha por alvo
`SalesPostsService.dispatch` SHALL logar, para cada alvo processado, a plataforma, o `connectionId`, se teve sucesso
e se é retryable — não só a linha final de fechamento do post.

#### Scenario: Post com dois alvos, um de cada resultado
- **WHEN** `dispatch` processa um post com um alvo que publica com sucesso e outro que falha
- **THEN** há uma linha de log para cada alvo com sua plataforma, `connectionId`, `success` e `retryable`

### Requirement: Conexões de canal têm trilha de auditoria
Criar, rotacionar a credencial e remover uma conexão em `automation/social-connections.service.ts` SHALL gravar um
`AuditLog`, com os mesmos nomes de ação já usados pelo módulo irmão `modules/social-connections`
(`SOCIAL_CONNECTION_CREATED`, `SOCIAL_CONNECTION_UPDATED` para rotação de credencial, `SOCIAL_CONNECTION_REVOKED`
para remoção).

#### Scenario: Criar conexão
- **WHEN** `SocialConnectionsService.create` (módulo `automation`) cria uma conexão
- **THEN** um `AuditLog` com `action: 'SOCIAL_CONNECTION_CREATED'`, `entity: 'SocialConnection'` e o `userId` é
  gravado

#### Scenario: Rotacionar credencial
- **WHEN** `SocialConnectionsService.update` (módulo `automation`) recebe `credential` preenchido
- **THEN** um `AuditLog` com `action: 'SOCIAL_CONNECTION_UPDATED'` é gravado

#### Scenario: Remover conexão
- **WHEN** `SocialConnectionsService.remove` (módulo `automation`) remove ou desativa uma conexão
- **THEN** um `AuditLog` com `action: 'SOCIAL_CONNECTION_REVOKED'` é gravado

### Requirement: Aprovar e rejeitar um post têm trilha de auditoria
`SalesPostsService.approve` e `.reject` SHALL gravar um `AuditLog` (`entity: 'SalesPost'`, `entityId` o id do post,
`userId`) quando a transição for bem-sucedida.

#### Scenario: Post aprovado
- **WHEN** `approve` grava `SCHEDULED` com sucesso
- **THEN** um `AuditLog` com uma ação de aprovação é gravado

#### Scenario: Post rejeitado
- **WHEN** `reject` grava `CANCELED` com sucesso
- **THEN** um `AuditLog` com uma ação de rejeição é gravado

### Requirement: admin/logs valida platform e status
`GET /automation/posts/admin/logs` SHALL validar `platform` e `status` via um DTO com `@IsEnum`, não via `@Query()`
cru. Um valor fora do enum SHALL devolver 400, nunca o 500 que viria do Prisma recebendo um valor inválido.

#### Scenario: Platform inválida
- **WHEN** `GET /automation/posts/admin/logs?platform=nao-existe`
- **THEN** a API devolve 400

#### Scenario: Status inválido
- **WHEN** `GET /automation/posts/admin/logs?status=nao-existe`
- **THEN** a API devolve 400

#### Scenario: Filtros válidos continuam funcionando
- **WHEN** `GET /automation/posts/admin/logs?platform=TELEGRAM&status=SENT`
- **THEN** a API devolve 200 com os logs filtrados, sem mudança de comportamento para valores válidos
