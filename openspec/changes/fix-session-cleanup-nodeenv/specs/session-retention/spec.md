## ADDED Requirements

### Requirement: Sessões expiradas são apagadas pelo job de retenção
`DataRetentionService.run()` SHALL apagar toda `Session` com `expiresAt` anterior ao instante da execução e SHALL NOT
apagar sessões ainda válidas. O resultado SHALL incluir a contagem em `expiredSessions`.

#### Scenario: Apaga só as expiradas
- **WHEN** o job roda
- **THEN** `session.deleteMany` é chamado com `where: { expiresAt: { lt: <agora> } }` e o resultado traz `expiredSessions`

#### Scenario: Segunda execução
- **WHEN** o job roda de novo sem novas expirações
- **THEN** `expiredSessions` é 0 e nada mais é alterado

#### Scenario: Falha do banco
- **WHEN** `session.deleteMany` rejeita
- **THEN** `run()` rejeita, o BullMQ retenta (`attempts: 3`) e nenhuma outra limpeza fica inconsistente
