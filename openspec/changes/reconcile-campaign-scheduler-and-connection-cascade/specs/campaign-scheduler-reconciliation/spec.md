## ADDED Requirements

### Requirement: O scheduler de campanhas ativas é reconciliado no bootstrap
No início do processo, toda `Campaign` com `status: 'ACTIVE'` e `approvalMode` diferente de `MANUAL` SHALL ter seu
agendamento recriado via `campaignQueue.upsertRepeatable`. Rodar essa reconciliação mais de uma vez (ex.: dois
restarts seguidos) SHALL NOT duplicar o agendamento de uma mesma campanha.

#### Scenario: Campanha ativa sem agendamento (Redis perdeu o estado)
- **WHEN** o processo sobe e existe uma `Campaign` `ACTIVE` não-`MANUAL` sem job repetível correspondente
- **THEN** a reconciliação chama `campaignQueue.upsertRepeatable` para essa campanha com seu `intervalMinutes`

#### Scenario: Reconciliação não duplica agendamento existente
- **WHEN** a reconciliação roda duas vezes seguidas (dois bootstraps) para a mesma campanha `ACTIVE`
- **THEN** só existe um job repetível para essa campanha (idempotente por `schedulerId`)

#### Scenario: Campanha MANUAL não é agendada
- **WHEN** existe uma `Campaign` `ACTIVE` com `approvalMode: 'MANUAL'`
- **THEN** a reconciliação não chama `upsertRepeatable` para ela (modo `MANUAL` só roda via `run-once` explícito)

### Requirement: Bloqueio permanente pausa a campanha imediatamente
Quando o worker agendado (`CampaignRunProcessor`, `jobId` presente) encontrar `runOnce` lançando uma exceção que não
se resolve sozinha num próximo tick (conta inativa, plano sem automação, canal desativado, sem produto aprovado, ou
template sem `{link}`), a campanha SHALL passar para `PAUSED` e seu agendamento SHALL ser removido
(`campaignQueue.removeRepeatable`) na mesma execução — sem esperar uma segunda ocorrência.

#### Scenario: Canal desativado bloqueia a campanha
- **WHEN** o worker roda `runOnce` de uma campanha cuja conexão foi desativada desde a última execução
- **THEN** a campanha passa a `PAUSED`, o agendamento é removido, um `AuditLog` é gravado e o dono recebe uma
  `Notification`

#### Scenario: Sem oferta elegível não pausa
- **WHEN** `runOnce` lança por "nenhum produto atende aos filtros" ou "nenhuma oferta com cupom válido"
- **THEN** a campanha continua `ACTIVE`, o agendamento não é removido, e `consecutiveFailures` não muda

### Requirement: N falhas de publicação consecutivas pausam a campanha
Um post criado por uma execução agendada que termina `FAILED` SHALL incrementar `Campaign.consecutiveFailures`; ao
atingir `CAMPAIGN_PAUSE_AFTER_FAILURES`, a campanha SHALL pausar (mesmo efeito do bloqueio permanente: `PAUSED`,
agendamento removido, `AuditLog`, `Notification`). Um post que termina `SENT` SHALL zerar `consecutiveFailures`.

#### Scenario: Falhas consecutivas atingem o limite
- **WHEN** `CAMPAIGN_PAUSE_AFTER_FAILURES` execuções seguidas do worker terminam com o post `FAILED`
- **THEN** na execução que atinge o limite, a campanha passa a `PAUSED` e o agendamento é removido

#### Scenario: Sucesso no meio zera o contador
- **WHEN** uma execução termina com o post `SENT` depois de algumas falhas (abaixo do limite)
- **THEN** `consecutiveFailures` volta a 0 e a campanha continua `ACTIVE`

### Requirement: run-once manual nunca pausa a campanha automaticamente
`runOnce` chamado sem `jobId` (disparo manual via `POST /campaigns/:id/run-once`) SHALL NOT alterar
`consecutiveFailures` nem pausar a campanha, mesmo que termine em erro ou em post `FAILED`.

#### Scenario: run-once manual falha
- **WHEN** o dono chama `run-once` manualmente e a execução falha (bloqueio permanente ou post `FAILED`)
- **THEN** a campanha permanece no status em que estava e `consecutiveFailures` não muda
