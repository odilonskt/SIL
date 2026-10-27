## ADDED Requirements

### Requirement: A credencial de canal é validada no cadastro
`automation/social-connections.service.ts` (`create` e `update`) SHALL recusar com 400, sem gravar nada, uma credencial que não seja JSON válido, que não traga os campos exigidos pela plataforma ou cujo destino não passe na política do cliente de saída. `imageUrl` em `CreateSalesPostDto` SHALL ser uma URL `https` de até 2048 caracteres.

#### Scenario: Webhook do Discord para host interno
- **WHEN** `create` recebe plataforma `DISCORD` e `credential = {"webhookUrl":"http://servico-interno:8080/x"}`
- **THEN** lança `BadRequestException` e `prisma.socialConnection.create` não é chamado

#### Scenario: Credencial que não é JSON
- **WHEN** `create` recebe `credential = "qualquer-texto"` para `POSTIZ`
- **THEN** lança `BadRequestException`

#### Scenario: Campo obrigatório ausente
- **WHEN** a credencial do Discord não traz `webhookUrl`
- **THEN** lança `BadRequestException`

#### Scenario: Atualização valida pela plataforma gravada
- **WHEN** `update` recebe uma nova `credential` para a conexão do usuário A, cuja plataforma gravada (lida por `findFirst` escopado por `id` e `userId`) é `DISCORD`, com `webhookUrl` interno
- **THEN** lança `BadRequestException` e `updateMany` não é chamado

#### Scenario: Atualização válida continua escopada
- **WHEN** `update` recebe uma credencial válida para a conexão do próprio usuário
- **THEN** a escrita é feita por `updateOwned` sobre `{ id, userId }`

#### Scenario: Conexão de outro usuário na atualização
- **WHEN** o usuário A atualiza o `id` de uma conexão do usuário B
- **THEN** lança `NotFoundException` e nada é alterado

#### Scenario: imageUrl inválida
- **WHEN** `POST /automation/posts` recebe `imageUrl = "http://interno/x"` ou `"file:///etc/passwd"`
- **THEN** a validação do DTO responde 400

### Requirement: O erro de publicação nunca carrega o corpo da resposta de terceiros
Todo publisher SHALL devolver `errorMessage` montado de uma lista fixa de mensagens por categoria (`O canal recusou a publicação (HTTP <status>)`, `Destino não permitido para este canal`, `Tempo esgotado ao falar com o canal`, `Falha de rede ao falar com o canal`, `Credencial do canal inválida`) e SHALL NOT incluir texto vindo de terceiros, de biblioteca de rede, de URL de credencial ou de token. O detalhe SHALL ir ao `Logger` do servidor, sem token nem URL de credencial.

#### Scenario: Discord devolve corpo no erro
- **WHEN** o destino do Discord responde `404` com o corpo `segredo-interno`
- **THEN** o `errorMessage` do resultado é `O canal recusou a publicação (HTTP 404)` e não contém `segredo-interno`

#### Scenario: Postiz devolve message e error
- **WHEN** o Postiz responde `400` com `{"message":["campo x"],"error":"detalhe-interno"}`
- **THEN** o `errorMessage` é `O canal recusou a publicação (HTTP 400)`

#### Scenario: Exceção de rede com URL na mensagem
- **WHEN** o cliente lança um erro cuja `message` contém a URL do webhook
- **THEN** o `errorMessage` é `Falha de rede ao falar com o canal` e o log não contém o token da URL

#### Scenario: Todos os publishers
- **WHEN** se roda o teste parametrizado sobre os 11 publishers que fazem requisição (Discord, Instagram, LINE, Notion, Postiz, Telegram, VK, WeChat, Weibo, WhatsApp e X) com respostas de erro contendo uma marca `CORPO-DE-TERCEIROS`
- **THEN** nenhum `errorMessage` retornado contém a marca

#### Scenario: Leitura pelo cliente
- **WHEN** `GET /automation/posts/:id` lista os alvos de um post que falhou
- **THEN** `targets[].errorMessage` é uma das mensagens fixas acima

### Requirement: Gerenciar conexões exige o plano de automação
Todas as rotas de `modules/social-connections/social-connections.controller.ts` (`GET`, `GET :provider`, `POST`, `DELETE :id`) SHALL ser protegidas por `PlanFeatureGuard`, como já são as rotas de `automation/social-connections.controller.ts`. O guard SHALL ser reutilizado, não copiado.

#### Scenario: Conta sem plano de automação
- **WHEN** um usuário cujo `PlanAccessService.hasApiAccess` é `false` chama `POST /social-connections`
- **THEN** a resposta é 403 e nenhuma conexão é criada nem testada (nenhuma requisição de saída é feita)

#### Scenario: Conta com plano
- **WHEN** um usuário com plano que inclui automação chama `POST /social-connections` com credencial válida
- **THEN** o fluxo segue como hoje

#### Scenario: Metadados das rotas
- **WHEN** se inspeciona o controller com `Reflect.getMetadata('__guards__', ...)`
- **THEN** as quatro rotas listam `PlanFeatureGuard`

### Requirement: A execução de campanha grava só mensagens seguras
`CampaignsService.runOnce` e `SalesPostsService.dispatch` SHALL persistir em `SalesPostTarget.errorMessage` somente o `errorMessage` devolvido pelo publisher, e SHALL NOT acrescentar texto de exceção.

#### Scenario: Publisher falha na campanha
- **WHEN** o publisher retorna `{ success: false, errorMessage: 'O canal recusou a publicação (HTTP 500)' }` na execução de uma campanha
- **THEN** `salesPostTarget.updateMany` recebe exatamente esse texto

#### Scenario: Publisher lança exceção inesperada
- **WHEN** `publisher.publish` lança um `Error` com mensagem contendo uma URL
- **THEN** o alvo é gravado como `FAILED` com `Falha de rede ao falar com o canal` e a mensagem original só aparece no log
