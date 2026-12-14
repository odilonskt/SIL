## ADDED Requirements

### Requirement: O bot só age para usuário cadastrado e verificado (BR-CHAN-021)

O sistema SHALL resolver, em todo comando do bot, o usuário do SIL a partir do identificador do Telegram/Discord. Sem
conta vinculada e com e-mail verificado (BR-AUTH-003), o bot SHALL responder só com o caminho de cadastro e de vínculo e
SHALL NOT executar nenhuma ação nem devolver dado de conta.

#### Scenario: desconhecido fala com o bot
- **WHEN** alguém sem vínculo envia `/start` ou qualquer comando ao bot
- **THEN** o bot responde com o link de cadastro do SIL e como vincular, sem citar nome, e-mail ou plano de ninguém

#### Scenario: conta com e-mail não verificado
- **WHEN** o usuário tenta vincular e o e-mail da conta não está verificado
- **THEN** o vínculo é recusado e a resposta pede a verificação do e-mail

#### Scenario: comando que age pelo usuário exige vínculo
- **WHEN** um usuário não vinculado envia `/divulgar`, `/stats` ou `/conectar`
- **THEN** nada é publicado, lido ou conectado

#### Scenario: bot adicionado a grupo por quem não tem cadastro
- **WHEN** o `my_chat_member` mostra que o bot foi adicionado por alguém sem vínculo
- **THEN** o bot não ativa publicação nem responde com dados do SIL nesse chat

#### Scenario: o front consulta o estado do vínculo
- **WHEN** um usuário autenticado chama `GET /bots/status`
- **THEN** recebe, por plataforma, `linked` e os links públicos do bot, sem token nem segredo

#### Scenario: sem enumeração de contas
- **WHEN** muitas mensagens de usuários desconhecidos chegam em sequência
- **THEN** a resposta é sempre a mesma e o limite de taxa por identificador impede varredura
