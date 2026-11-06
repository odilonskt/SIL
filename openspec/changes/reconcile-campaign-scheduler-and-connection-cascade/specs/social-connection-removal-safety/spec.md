## ADDED Requirements

### Requirement: Remover conexão em uso desativa em vez de apagar
`SocialConnectionsService.remove` (módulo `automation`) SHALL verificar, antes de apagar, se a conexão tem algum
`SalesPostTarget` com `status: 'SCHEDULED'` ou alguma `Campaign` com `status: 'ACTIVE'` usando-a. Havendo pelo menos
um dos dois, `remove` SHALL desativar a conexão (`isActive: false`) em vez de apagá-la, e a resposta SHALL indicar
que a conexão foi desativada, não removida. Sem nenhum dos dois, `remove` SHALL apagar a conexão normalmente.

#### Scenario: Conexão com post agendado
- **WHEN** o dono tenta remover uma conexão que é alvo de um `SalesPostTarget` `SCHEDULED`
- **THEN** a conexão é desativada (`isActive: false`), não apagada, e a resposta indica a desativação

#### Scenario: Conexão de campanha ativa
- **WHEN** o dono tenta remover uma conexão usada por uma `Campaign` `ACTIVE`
- **THEN** a conexão é desativada, não apagada, e a `Campaign` continua existindo sem alteração de status por esta
  operação

#### Scenario: Conexão sem uso pendente
- **WHEN** o dono remove uma conexão sem post `SCHEDULED` nem campanha `ACTIVE` associados
- **THEN** a conexão é apagada normalmente, como hoje

### Requirement: Histórico de publicação sobrevive à remoção de uma conexão
A relação `SalesPostTarget.connection` SHALL usar `onDelete: SetNull` (não `Cascade`): caso uma conexão seja apagada
por qualquer caminho, os `SalesPostTarget` que a referenciavam SHALL continuar existindo, com `connectionId` nulo,
em vez de serem apagados junto.

#### Scenario: Conexão apagada não leva o histórico junto
- **WHEN** uma `SocialConnection` com `SalesPostTarget`s `SENT`/`FAILED` associados é apagada
- **THEN** os `SalesPostTarget` continuam existindo (consulta por `salesPostId` ainda os encontra), com
  `connectionId` nulo
