## ADDED Requirements

### Requirement: Intervalo mínimo por canal em post manual
`PlanAccessService.assertPublishCadence(userId, connectionIds, minIntervalSeconds)` SHALL lançar um erro claro (409
ou 429) quando qualquer conexão em `connectionIds` tiver um `SalesPostTarget` com status `SENT` ou `SCHEDULED` criado
há menos de `minIntervalSeconds`. `SalesPostsService.create` SHALL chamar esse método com um intervalo configurado
por ambiente (`SALES_POST_MIN_CHANNEL_INTERVAL_SECONDS`) antes de criar o post.

#### Scenario: Canal publicou há poucos segundos
- **WHEN** `POST /automation/posts` inclui uma conexão que recebeu um post há menos de
  `SALES_POST_MIN_CHANNEL_INTERVAL_SECONDS`
- **THEN** a criação é recusada com um erro claro e nenhum `SalesPost` novo é criado

#### Scenario: Canal livre
- **WHEN** nenhuma conexão do post teve envio dentro do intervalo mínimo
- **THEN** a criação prossegue normalmente

### Requirement: run-once manual respeita o intervalo da própria campanha
`CampaignsService.runOnce`, quando chamado sem `jobId` (disparo manual via `POST /campaigns/:id/run-once`), SHALL
chamar `assertPublishCadence` com a conexão da campanha e `campaign.intervalMinutes * 60` segundos antes de gerar um
novo post. O disparo agendado pelo worker (`jobId` presente) SHALL NOT ser afetado por essa checagem.

#### Scenario: run-once manual chamado logo depois de uma execução
- **WHEN** o dono chama `POST /campaigns/:id/run-once` menos de `intervalMinutes` minutos depois do último
  `SalesPost` dessa campanha
- **THEN** a chamada é recusada com um erro claro (409/429) e nenhum post novo é criado; a execução do worker
  agendado continua rodando no intervalo configurado sem ser afetada

#### Scenario: run-once manual chamado depois do intervalo
- **WHEN** já se passou mais que `intervalMinutes` desde o último post da campanha
- **THEN** o `run-once` manual prossegue normalmente
