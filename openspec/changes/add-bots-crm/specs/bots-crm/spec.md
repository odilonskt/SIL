## ADDED Requirements

### Requirement: Admin cria bot atribuído a um usuário
O sistema SHALL permitir que `ADMIN` crie um bot (plataforma, rótulo, credencial) vinculado a um usuário existente e
ativo. A credencial SHALL ser criptografada ao gravar e SHALL NOT aparecer em nenhuma resposta, log ou `AuditLog`. O bot
SHALL nascer com `managedByAdmin=true` e `createdByAdminId` do admin.

#### Scenario: bot criado e entregue
- **GIVEN** um `ADMIN` e um usuário ativo
- **WHEN** o admin cria um bot Telegram para esse usuário
- **THEN** o usuário passa a ver o bot em `GET /automation/connections` com `managedByAdmin=true`, sem credencial,
  e existe `AuditLog` `BOT_ASSIGNED` com o `userId` do admin

#### Scenario: USER não cria bot para outro usuário
- **GIVEN** um usuário com papel `USER`
- **WHEN** ele chama `POST admin/bots`
- **THEN** a resposta é 403 e nada é criado

#### Scenario: credencial nunca volta
- **GIVEN** um bot criado pelo admin
- **WHEN** admin ou usuário lê o bot por qualquer rota
- **THEN** a resposta não contém `credential` nem o valor enviado

#### Scenario: usuário inexistente ou desativado
- **GIVEN** um `userId` que não existe ou está desativado
- **WHEN** o admin cria o bot
- **THEN** a resposta é 404 e nada é criado

### Requirement: Admin libera vaga e usuário conecta a própria credencial
O sistema SHALL permitir que `ADMIN` crie uma vaga (`BotSlot`) para um usuário e uma plataforma. O usuário dono SHALL
conectar a própria credencial na vaga, que SHALL virar uma `SocialConnection` dele e fechar a vaga na mesma transação.
Só o usuário da vaga SHALL poder ocupá-la.

#### Scenario: usuário ocupa a vaga
- **GIVEN** uma vaga `OPEN` de Discord para o usuário A
- **WHEN** A envia um webhook https válido do Discord
- **THEN** existe uma `SocialConnection` de A com `managedByAdmin=false`, a vaga fica `CLAIMED` com `connectionId`, e
  existe `AuditLog` `BOT_SLOT_CLAIMED`

#### Scenario: vaga de outro usuário
- **GIVEN** uma vaga `OPEN` do usuário A
- **WHEN** o usuário B tenta ocupá-la
- **THEN** a resposta é 404 e a vaga segue `OPEN`

#### Scenario: vaga já ocupada ou revogada
- **GIVEN** uma vaga `CLAIMED` ou `REVOKED`
- **WHEN** o dono tenta ocupá-la de novo
- **THEN** a resposta é 404 e nenhuma conexão nova é criada

#### Scenario: credencial inválida não consome a vaga
- **GIVEN** uma vaga `OPEN` de Discord
- **WHEN** o usuário envia uma credencial que não é webhook https do Discord
- **THEN** a resposta é 400 e a vaga segue `OPEN`

#### Scenario: vaga duplicada
- **GIVEN** já existe vaga `OPEN` do usuário A para Telegram
- **WHEN** o admin cria outra igual
- **THEN** a resposta é 409

### Requirement: Usuário administra o próprio bot
O sistema SHALL permitir que o usuário veja, renomeie, pause e retome os próprios bots e veja o status e os logs só
deles. O escopo SHALL ser `where: { userId }` do token; um ID de outro usuário SHALL resultar em 404.

#### Scenario: pausar bot
- **GIVEN** um bot ativo do usuário
- **WHEN** ele o pausa
- **THEN** `isActive=false` e o dispatch pula o bot, como hoje

#### Scenario: bot de outro usuário
- **GIVEN** um bot do usuário A
- **WHEN** o usuário B tenta pausar, renomear ou ler os logs desse bot
- **THEN** a resposta é 404

### Requirement: Bot entregue pelo admin é protegido do usuário
Para `managedByAdmin=true`, o sistema SHALL recusar com 403 a troca de credencial e a remoção pelo usuário, e SHALL
aceitar só `label` e `isActive`.

#### Scenario: usuário tenta trocar a credencial
- **GIVEN** um bot com `managedByAdmin=true`
- **WHEN** o dono envia `credential` em `PUT /automation/connections/:id`
- **THEN** a resposta é 403 e a credencial não muda

#### Scenario: usuário tenta apagar
- **GIVEN** um bot com `managedByAdmin=true`
- **WHEN** o dono chama `DELETE /automation/connections/:id`
- **THEN** a resposta é 403 e o bot continua existindo

#### Scenario: bot do próprio usuário segue como hoje
- **GIVEN** um bot com `managedByAdmin=false`
- **WHEN** o dono troca a credencial ou apaga
- **THEN** o comportamento é o atual (inclusive 409 se houver envio agendado ou campanha ativa)

### Requirement: Admin gerencia qualquer bot
O sistema SHALL permitir que `ADMIN` pause, retome, renomeie, reatribua, troque a credencial e revogue qualquer bot.
Reatribuir ou revogar bot com envio agendado ou campanha ativa SHALL resultar em 409.

#### Scenario: troca de credencial auditada
- **GIVEN** um bot qualquer
- **WHEN** o admin troca a credencial
- **THEN** a nova credencial é gravada criptografada e existe `AuditLog` `BOT_CREDENTIAL_ROTATED` sem a credencial

#### Scenario: reatribuir bot em uso
- **GIVEN** um bot com campanha ativa
- **WHEN** o admin o reatribui a outro usuário
- **THEN** a resposta é 409 e o dono não muda

#### Scenario: falha na auditoria desfaz a ação
- **GIVEN** a gravação do `AuditLog` falha
- **WHEN** o admin troca a credencial
- **THEN** a credencial antiga continua valendo e a resposta é de erro

### Requirement: Leitura para SUPPORT e ANALYST
`SUPPORT` e `ANALYST` SHALL listar bots e vagas sem credencial e SHALL NOT executar escrita.

#### Scenario: SUPPORT tenta criar
- **GIVEN** um usuário `SUPPORT`
- **WHEN** ele chama qualquer rota de escrita de `admin/bots`
- **THEN** a resposta é 403

#### Scenario: papel no corpo é ignorado
- **GIVEN** um `USER` que envia `role=ADMIN` ou `userId` de outro no corpo de uma rota de usuário
- **WHEN** a requisição é processada
- **THEN** o papel e o `userId` do token prevalecem e nada de outro usuário é lido ou alterado
