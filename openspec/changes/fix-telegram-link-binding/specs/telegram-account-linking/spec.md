## ADDED Requirements

### Requirement: O código de vínculo por e-mail só vale para o Telegram que o pediu
`TelegramBotService.handleVincular` SHALL gravar o `telegramId` solicitante (`message.from.id`) no `TelegramLinkCode`, e `confirmCode` SHALL aceitar um código ligado a um `telegramId` somente quando o `telegramId` de quem confirma for o mesmo. Para qualquer outro `telegramId`, o código SHALL ser indistinguível de um inexistente (mesma mensagem "Código inválido ou expirado.", sem tocar em `User.telegramChatId`).

#### Scenario: Outro usuário do Telegram tenta o código
- **WHEN** o `telegramId` "111" pede `/vincular` para um e-mail existente e o `telegramId` "222" envia `/confirmar` com o código correto
- **THEN** a resposta a "222" é "Código inválido ou expirado.", `User.telegramChatId` não é alterado, o código continua sem `usedAt`, e o erro conta no limite de tentativas de "222"

#### Scenario: O próprio solicitante confirma
- **WHEN** o `telegramId` "111" envia `/confirmar` com o código recebido por e-mail, dentro do prazo
- **THEN** `User.telegramChatId` do dono do e-mail passa a "111", o código fica com `usedAt`, a auditoria `TELEGRAM_LINKED` é gravada e o bot responde "Conta conectada!"

#### Scenario: Código do painel continua valendo para qualquer Telegram
- **WHEN** o usuário logado gera o link do painel (`createDeepLinkCode`, `telegramId` nulo) e abre `https://t.me/<bot>?start=<código>` com qualquer `telegramId`
- **THEN** o `confirmCode` vincula esse `telegramId` à conta que gerou o link, e o código não vale uma segunda vez

### Requirement: O código por e-mail é forte e só existe um pendente por Telegram
O código enviado por e-mail SHALL ter 8 caracteres do alfabeto `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, gerados com `crypto.randomInt` (CSPRNG), e SHALL ser guardado somente como hash SHA-256. Um `telegramId` SHALL ter no máximo um código por e-mail pendente: um novo `/vincular` do mesmo `telegramId` invalida o anterior, mesmo para outro e-mail.

#### Scenario: Formato do código
- **WHEN** `handleVincular` gera um código para um e-mail existente e ativo
- **THEN** o valor passado a `mail.sendTelegramLinkCodeEmail` casa com `^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$` e a linha gravada guarda só `codeHash`

#### Scenario: Segundo pedido do mesmo Telegram
- **WHEN** o `telegramId` "111" pede `/vincular` para o e-mail A e depois para o e-mail B
- **THEN** o código do e-mail A deixa de existir (não confirma mais) e só o código do e-mail B está pendente para "111"

#### Scenario: Atacante tenta várias vítimas com o mesmo Telegram
- **WHEN** o `telegramId` "111" pede `/vincular` para 10 e-mails diferentes dentro de uma hora
- **THEN** no máximo 1 código está pendente para "111" ao final, e do 4º pedido em diante nenhum código é criado (ver o requisito de limite de pedidos)

### Requirement: Tentativas de confirmação são limitadas por Telegram, com bloqueio
O sistema SHALL contar em Redis os erros de confirmação por `telegramId` (código inexistente, expirado, usado ou ligado a outro `telegramId`), tanto em `/confirmar` quanto em `/start <código>`. No 5º erro dentro de 15 minutos, o `telegramId` SHALL ficar bloqueado por 1 hora: durante o bloqueio toda confirmação é recusada sem consultar o banco, mesmo com o código correto. Um acerto SHALL zerar o contador.

#### Scenario: Quinto erro trava o Telegram
- **WHEN** o `telegramId` "222" envia 5 códigos errados em `/confirmar`
- **THEN** a 6ª tentativa, mesmo com o código correto, recebe a mensagem de bloqueio e `prisma.telegramLinkCode.findUnique`/`findFirst` não é chamado

#### Scenario: Bloqueio expira
- **WHEN** passa 1 hora depois do bloqueio (chave `tg:lock:<telegramId>` expirada)
- **THEN** o `telegramId` volta a poder confirmar, com o contador zerado

#### Scenario: Acerto zera o contador
- **WHEN** o `telegramId` "111" erra 3 vezes e depois acerta o código dele
- **THEN** o vínculo é criado e o contador `tg:attempts:111` é removido

#### Scenario: Redis indisponível nega
- **WHEN** o cliente Redis lança erro ao ler ou incrementar o contador
- **THEN** `/confirmar` e `/vincular` respondem com mensagem de indisponibilidade temporária, nenhum código é criado nem aceito, e o erro é logado sem o código

### Requirement: Pedidos de vínculo são limitados por Telegram e por e-mail sem revelar contas
`/vincular` SHALL ser limitado a 3 pedidos por hora por `telegramId` e a 3 por hora por e-mail (chave com o SHA-256 do e-mail em minúsculas, nunca o e-mail em texto puro). Acima do limite, o sistema SHALL NOT criar código nem enviar e-mail, e SHALL responder com a mesma mensagem genérica que dá hoje ("Se esse e-mail existir na nossa base, você vai receber um código...") para e-mail existente, inexistente ou inativo.

#### Scenario: Limite por Telegram
- **WHEN** o `telegramId` "111" envia 4 `/vincular` (e-mails distintos e existentes) em 1 hora
- **THEN** `mail.sendTelegramLinkCodeEmail` é chamado 3 vezes e a resposta do 4º pedido é idêntica à dos três primeiros

#### Scenario: Limite por e-mail (mail-bomb)
- **WHEN** 4 `telegramId` diferentes pedem `/vincular` para o mesmo e-mail da vítima em 1 hora
- **THEN** `mail.sendTelegramLinkCodeEmail` é chamado 3 vezes no máximo e a resposta do 4º pedido é idêntica às demais

#### Scenario: Sem enumeração de contas
- **WHEN** `/vincular` recebe um e-mail inexistente, um inativo e um existente
- **THEN** as três respostas ao usuário do bot têm exatamente o mesmo texto, e os três pedidos contam nos mesmos limites

#### Scenario: E-mail nunca aparece em chave nem em log
- **WHEN** se inspecionam as chaves Redis criadas e as chamadas ao logger durante `/vincular`
- **THEN** nenhuma contém o e-mail em texto puro

### Requirement: Regras atuais do vínculo são preservadas
O sistema SHALL continuar recusando códigos expirados ou já usados, SHALL continuar impedindo que um `telegramId` já vinculado a uma conta se vincule a outra sem `/desvincular`, e SHALL continuar usando uma única transação para atualizar `User`, marcar `usedAt` e gravar a auditoria.

#### Scenario: Código expirado
- **WHEN** o solicitante confirma depois de `expiresAt`
- **THEN** a resposta é "Código inválido ou expirado." e nada é alterado

#### Scenario: Telegram já vinculado a outra conta
- **WHEN** o `telegramId` "111" já é o `telegramChatId` da conta X e confirma um código da conta Y
- **THEN** a resposta pede `/desvincular` antes e `User` da conta Y não é alterado
