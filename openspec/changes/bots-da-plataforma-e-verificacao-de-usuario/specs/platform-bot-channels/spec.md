## ADDED Requirements

### Requirement: Conexão de canal pelo bot da plataforma (BR-CHAN-019)

O sistema SHALL permitir conectar um grupo/canal do Telegram ou do Discord usando o bot da plataforma, sem o usuário
informar token. A conexão SHALL nascer só depois de o usuário vinculado provar que é admin do chat, e o token da
plataforma SHALL ficar apenas no ambiente: a conexão guarda só o identificador do chat e a marca "bot da plataforma".

#### Scenario: Telegram, admin conecta o grupo
- **WHEN** o usuário gera um código em `POST /telegram-bot/connect-code`, adiciona o bot ao grupo e envia `/conectar CÓDIGO` nele
- **THEN** o bot confere que o remetente é o usuário dono do código e admin do chat (`getChatMember`), cria a conexão com o `chatId` e responde confirmando

#### Scenario: quem não é admin não conecta
- **WHEN** um membro comum envia `/conectar CÓDIGO` no grupo
- **THEN** nenhuma conexão é criada e o bot responde que só administradores conectam o grupo

#### Scenario: código de outro usuário ou expirado
- **WHEN** o código é de outro usuário, já foi usado ou passou de 15 minutos
- **THEN** a conexão não é criada e o código não pode ser reaproveitado

#### Scenario: um chat, um dono ativo
- **WHEN** o chat já está conectado à conta de outro usuário e um administrador atual, verificado, envia `/conectar` com um código dele
- **THEN** a conexão anterior é desativada (e auditada como revogada) e a nova é criada para quem prova ser administrador agora; o dono antigo não bloqueia o chat

#### Scenario: a marca do bot da plataforma só vem do servidor
- **WHEN** um usuário envia uma credencial com `viaPlatformBot` ao criar ou editar uma conexão, ou tenta trocar a credencial ou reativar por PATCH uma conexão do bot da plataforma
- **THEN** a requisição é recusada e o token do bot da plataforma nunca é usado para um chat que não passou pelo `/conectar`

#### Scenario: bot removido revoga
- **WHEN** o Telegram envia `my_chat_member` informando que o bot saiu ou foi removido do chat
- **THEN** a conexão desse chat é desativada e os envios futuros para ela falham com mensagem clara

#### Scenario: limite do plano
- **WHEN** o usuário já está no limite de conexões do plano (BR-CHAN-015)
- **THEN** `/conectar` responde que o plano não permite mais conexões e nada é criado

#### Scenario: Discord, publicação pelo bot da plataforma
- **WHEN** um usuário com permissão de gerenciar o servidor executa o comando de conexão com o código no canal
- **THEN** a conexão guarda o `channelId` e as publicações usam o REST do Discord com o token do bot da plataforma

#### Scenario: o token da plataforma nunca sai
- **WHEN** qualquer rota lista ou lê a conexão
- **THEN** a resposta não contém token nem credencial da plataforma
