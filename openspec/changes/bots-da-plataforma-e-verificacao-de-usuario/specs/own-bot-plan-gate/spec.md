## ADDED Requirements

### Requirement: Bot próprio depende de recurso do plano (BR-CHAN-020)

O sistema SHALL ter `Plan.allowOwnBot` (Boolean, padrão `false`). Criar conexão `TELEGRAM` com `botToken` próprio ou
`DISCORD` com `webhookUrl` próprio SHALL exigir `allowOwnBot` no plano ativo do usuário; sem ele, a resposta é 403 antes
de validar ou gravar a credencial.

#### Scenario: plano sem a flag recusa token próprio
- **WHEN** um usuário cujo plano tem `allowOwnBot=false` envia `POST /automation/connections` com `platform=TELEGRAM` e `credential` contendo `botToken`
- **THEN** a resposta é 403 e nenhuma conexão é criada

#### Scenario: plano com a flag aceita token próprio
- **WHEN** o plano tem `allowOwnBot=true` e o usuário envia `botToken` e `chatId` válidos
- **THEN** a conexão é criada, cifrada, e conta no limite de conexões do plano (BR-CHAN-015)

#### Scenario: conexão própria existente segue publicando
- **WHEN** um usuário já tem conexão com `botToken` próprio e o plano dele não tem `allowOwnBot`
- **THEN** a publicação por essa conexão continua funcionando, mas ela não pode ser recriada nem ter o token trocado

#### Scenario: migration não libera nada
- **WHEN** a migration roda
- **THEN** todos os planos existentes ficam com `allowOwnBot=false`
