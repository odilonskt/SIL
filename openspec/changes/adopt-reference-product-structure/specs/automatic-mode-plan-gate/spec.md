## ADDED Requirements

### Requirement: Modo automático liberado por plano
O sistema SHALL permitir criar ou ativar campanha com `approvalMode = AUTOMATIC` somente se o plano do usuário tiver `automaticModeEnabled = true`, decidido por `PlanAccessService`. Os modos `SEMI_AUTOMATIC` e `MANUAL` SHALL continuar liberados em todos os planos. O valor por plano vem do seed e da tabela `Plan`, nunca de constante no código.

#### Scenario: Plano sem modo automático
- **WHEN** usuário com plano `automaticModeEnabled = false` cria campanha AUTOMATIC
- **THEN** a API responde 403 com mensagem de plano e nada é gravado

#### Scenario: Plano com modo automático
- **WHEN** usuário com plano `automaticModeEnabled = true` cria campanha AUTOMATIC
- **THEN** a campanha é criada

#### Scenario: Modo semi-automático sempre permitido
- **WHEN** usuário de plano sem modo automático cria campanha SEMI_AUTOMATIC
- **THEN** a campanha é criada

#### Scenario: Rebaixamento de plano
- **WHEN** o dono de uma campanha AUTOMATIC ativa passa a um plano sem o recurso e o próximo disparo roda
- **THEN** o disparo gera rascunho (como SEMI_AUTOMATIC) em vez de publicar sozinho, e a campanha não é apagada

#### Scenario: Migração aditiva
- **WHEN** `prisma migrate deploy` roda sobre um banco com planos existentes
- **THEN** a coluna existe com o valor padrão definido no seed e nenhuma linha é perdida
