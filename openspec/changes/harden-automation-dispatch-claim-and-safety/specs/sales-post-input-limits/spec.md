## ADDED Requirements

### Requirement: DTOs de post e conexão têm limites de tamanho
`CreateSalesPostDto.message` SHALL ter `@MaxLength`. `CreateSocialConnectionDto.label` e `.credential` SHALL ter
`@MaxLength`. Um valor acima do limite SHALL devolver 400.

#### Scenario: Mensagem acima do limite
- **WHEN** `POST /automation/posts` envia `message` maior que o `@MaxLength` configurado
- **THEN** a API devolve 400 antes de qualquer consulta ao banco

#### Scenario: Label ou credential de conexão acima do limite
- **WHEN** `POST /automation/connections` envia `label` ou `credential` maior que o `@MaxLength` configurado
- **THEN** a API devolve 400

### Requirement: connectionIds tem teto e não aceita duplicata
`CreateSalesPostDto.connectionIds` SHALL ter `@ArrayMaxSize` e `@ArrayUnique`. Uma lista com mais ids que o teto, ou
com algum id repetido, SHALL devolver 400 antes de qualquer consulta ao banco.

#### Scenario: Lista de conexões maior que o teto
- **WHEN** `POST /automation/posts` envia `connectionIds` com mais entradas que o `@ArrayMaxSize` configurado
- **THEN** a API devolve 400

#### Scenario: Id de conexão duplicado
- **WHEN** `POST /automation/posts` envia `connectionIds` com o mesmo id repetido
- **THEN** a API devolve 400 (nunca o 404 enganoso que viria de `findMany` devolver menos linhas que
  `connectionIds.length`)
