## ADDED Requirements

### Requirement: IP e user-agent expiram por prazo configurável
Um job diário SHALL definir `ip` e `userAgent` como `NULL` em `AffiliateLinkClick`, `ProductViewLog` e `ApiKeyRequestLog` (esta só tem `ip`) com `createdAt` anterior a `PII_RETENTION_DAYS` dias (padrão 90), e em `AuditLog` com `createdAt` anterior a `AUDIT_LOG_PII_RETENTION_DAYS` dias (padrão 365). As linhas SHALL permanecer; nenhuma outra coluna SHALL mudar.

#### Scenario: Clique antigo é anonimizado
- **WHEN** existe um `AffiliateLinkClick` de 120 dias com `ip` e `userAgent`, e o prazo é 90
- **THEN** após o job, `ip` e `userAgent` são `NULL`, a linha continua existindo, e a contagem de cliques do link não muda

#### Scenario: Registro recente é preservado
- **WHEN** existe um `ProductViewLog` de 10 dias
- **THEN** o job não altera `ip` nem `userAgent`

#### Scenario: Log de uso de chave
- **WHEN** existe um `ApiKeyRequestLog` de 120 dias com `ip`
- **THEN** o `ip` vira `NULL` e `endpoint`, `statusCode` e `createdAt` ficam intactos

#### Scenario: Auditoria tem prazo próprio
- **WHEN** existe um `AuditLog` de 120 dias e outro de 400 dias, com os prazos padrão
- **THEN** o de 120 dias mantém `ip` e `userAgent`, e o de 400 dias fica com `NULL` nos dois

#### Scenario: Prazos configurados
- **WHEN** `PII_RETENTION_DAYS=30`
- **THEN** um clique de 45 dias é anonimizado

#### Scenario: Prazo inválido
- **WHEN** `validateEnv` recebe `PII_RETENTION_DAYS=0` ou `AUDIT_LOG_PII_RETENTION_DAYS=abc`
- **THEN** lança erro citando o nome da variável (limites: inteiro de 7 a 3650)

### Requirement: O job é idempotente, em lotes e roda uma única vez por ciclo
O job SHALL processar cada tabela em lotes de até 5000 linhas, repetindo até não restar linha elegível (`createdAt` antigo e `ip` ou `userAgent` não nulo), SHALL poder rodar duas vezes seguidas sem efeito na segunda, e SHALL ser registrado como agendador repetível do BullMQ (`upsertJobScheduler` com id fixo), de modo que registrar duas vezes resulte em um único agendador.

#### Scenario: Lotes
- **WHEN** há 12 000 linhas elegíveis em uma tabela
- **THEN** o job executa 3 atualizações (5000, 5000, 2000) e depois uma quarta que afeta 0 linhas e encerra

#### Scenario: Segunda execução
- **WHEN** o job roda de novo logo depois
- **THEN** nenhuma linha é afetada

#### Scenario: Registro duplicado
- **WHEN** o módulo é inicializado duas vezes (duas réplicas)
- **THEN** existe um único agendador `pii-retention` no Redis

#### Scenario: Falha no meio
- **WHEN** o banco falha no segundo lote
- **THEN** o job lança erro (o BullMQ registra e agenda nova tentativa), o primeiro lote permanece aplicado e a execução seguinte conclui o restante

### Requirement: A detecção de novo dispositivo continua coerente com a retenção
Dentro do prazo de `AUDIT_LOG_PII_RETENTION_DAYS`, `AuthService` SHALL continuar identificando como conhecido um IP ou user-agent já visto em `LOGIN`/`USER_CREATED`; depois do prazo, um login desse dispositivo MAY ser tratado como novo uma vez, e nenhum erro SHALL ocorrer pela ausência de `ip` ou `userAgent` nas linhas antigas.

#### Scenario: Login conhecido dentro do prazo
- **WHEN** o usuário entra do mesmo IP de um `LOGIN` de 100 dias
- **THEN** o aviso de novo dispositivo não é enviado

#### Scenario: Linhas anonimizadas não quebram o login
- **WHEN** todas as linhas de `LOGIN` do usuário têm `ip` e `userAgent` `NULL`
- **THEN** `isNewDeviceOrIp` retorna `true` sem lançar exceção
