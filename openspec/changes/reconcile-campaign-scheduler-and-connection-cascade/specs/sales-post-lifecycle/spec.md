## ADDED Requirements

### Requirement: Um post sem nenhum alvo nunca fecha como enviado
Ao concluir um disparo, `SalesPostsService.dispatch` SHALL exigir pelo menos um alvo para considerar o post
`SENT` — uma lista de alvos vazia (ex.: todos os alvos sumiram por uma conexão removida) SHALL resultar em `FAILED`
com um motivo registrado, nunca em `SENT`.

#### Scenario: Todos os alvos de um post desaparecem antes do disparo
- **WHEN** `dispatch` roda para um post cujos alvos foram todos removidos (conexão apagada entre agendar e
  despachar) e a consulta de alvos devolve uma lista vazia
- **THEN** o post termina `FAILED`, nunca `SENT`

#### Scenario: Post com alvos normais continua funcionando
- **WHEN** `dispatch` roda para um post com um ou mais alvos e todos terminam `SENT`
- **THEN** o post termina `SENT` (comportamento existente preservado)

### Requirement: Alvo sem conexão associada é falha permanente, não retry eterno
Um `SalesPostTarget` cujo `connectionId` for nulo (conexão removida depois de `SetNull` na FK) SHALL ser tratado como
falha permanente ("Canal removido") por `dispatch`, nunca deixado `SCHEDULED` esperando um retry que nunca vai
resolver o problema.

#### Scenario: Alvo com conexão removida
- **WHEN** `dispatch` encontra um alvo `SCHEDULED` cujo `connectionId` é nulo
- **THEN** o alvo termina `FAILED` com uma mensagem clara, sem chamar nenhum publisher
