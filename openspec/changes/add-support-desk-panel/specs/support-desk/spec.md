## ADDED Requirements

### Requirement: Fila e conversa restritas por papel e ownership
O sistema SHALL permitir que apenas ADMIN e SUPPORT listem, abram e respondam chamados de qualquer usuário, com
filtro por status, busca e paginação no servidor, e SHALL permitir que um USER leia só os próprios chamados e só
as mensagens públicas. O papel e o `userId` SHALL ser checados no servidor, nunca vindos do cliente.

#### Scenario: USER não acessa a fila da equipe
- **WHEN** um USER chama a rota de listagem da equipe
- **THEN** a resposta é 403

#### Scenario: Chamado de outro usuário responde 404
- **WHEN** o usuário A chama a leitura ou a resposta de um chamado do usuário B
- **THEN** a resposta é 404 e nada do chamado é revelado

#### Scenario: Filtro e paginação no servidor
- **WHEN** o SUPPORT lista com `status=OPEN`, uma busca e `limit` válido
- **THEN** só chamados `OPEN` que casam com a busca voltam, no máximo `limit`, e um `status` inválido resulta em 400

### Requirement: Nota interna nunca chega ao cliente nem sai por e-mail
Uma `SupportTicketMessage` marcada como interna SHALL aparecer só para ADMIN e SUPPORT, SHALL ficar fora do
`select` das rotas do USER e SHALL NOT disparar e-mail nem notificação ao dono do chamado.

#### Scenario: Nota interna fora da resposta do USER
- **GIVEN** um chamado com uma mensagem pública e uma nota interna
- **WHEN** o dono lista ou abre o chamado
- **THEN** só a mensagem pública está no payload

#### Scenario: Nota interna não envia e-mail
- **WHEN** o SUPPORT adiciona uma nota interna
- **THEN** a camada de e-mail não é chamada e nenhuma notificação é criada para o dono

### Requirement: Resposta pública do suporte envia e-mail pela camada única
Uma resposta pública do SUPPORT ou ADMIN SHALL gravar uma `SupportTicketMessage` pública e SHALL enfileirar um
e-mail transacional ao dono do chamado pela camada única de envio (#164), com template no idioma do usuário (#165) e
categoria transacional (#166). O sistema SHALL limitar as respostas por e-mail por chamado a uma cota configurada em
`env.schema.ts` e SHALL NOT oferecer envio para múltiplos destinatários.

#### Scenario: Resposta pública gera mensagem e e-mail
- **WHEN** o SUPPORT envia uma resposta pública a um chamado do usuário A
- **THEN** existe uma nova mensagem pública e um único e-mail enfileirado, só para o e-mail do usuário A

#### Scenario: Falha de e-mail não perde a resposta
- **GIVEN** que a camada de e-mail falha ao enfileirar
- **WHEN** o SUPPORT envia uma resposta pública
- **THEN** a mensagem continua gravada, a requisição responde sucesso com indicação de envio pendente ou falho e a
  falha é registrada sem endereço de e-mail no log

#### Scenario: Cota por chamado
- **GIVEN** que o chamado atingiu a cota de e-mails de resposta
- **WHEN** o SUPPORT envia outra resposta pública
- **THEN** a mensagem é gravada, nenhum e-mail novo sai e a resposta informa que a cota foi atingida

### Requirement: Contexto do cliente somente leitura e sem segredos
O sistema SHALL expor ao SUPPORT e ao ADMIN, no detalhe do chamado, um contexto somente leitura do dono: plano e
status da assinatura, canais com falha recente de publicação, estado de vínculo de Telegram e Discord (vinculado
sim ou não), últimos erros de publicação e IP mascarado. O contexto SHALL NOT incluir `credential`, token, segredo,
corpo de requisição nem valores financeiros (preço do plano, `Payment.amount`, receita), e SHALL NOT oferecer
rota de escrita.

#### Scenario: SUPPORT vê contexto sem valores nem segredos
- **WHEN** o SUPPORT abre o contexto de um chamado
- **THEN** o payload tem plano e status da assinatura, canais, vínculos e erros recentes, e não contém `credential`,
  `price`, `amount`, tokens nem corpo de requisição (teste varre as chaves do JSON)

#### Scenario: IP mascarado
- **GIVEN** um usuário com `UserIpSession` de IP `203.0.113.45`
- **WHEN** o SUPPORT abre o contexto
- **THEN** o IP volta mascarado (último octeto oculto) e nunca completo

#### Scenario: Contexto só do dono do chamado
- **WHEN** o SUPPORT pede o contexto de um chamado inexistente
- **THEN** a resposta é 404

#### Scenario: USER não lê contexto
- **WHEN** um USER chama a rota de contexto de qualquer chamado
- **THEN** a resposta é 403

### Requirement: Auditoria de leitura e de ação do suporte
Toda leitura do contexto de cliente e toda ação do SUPPORT ou ADMIN no chamado (responder, nota interna, atribuir,
mudar status ou prioridade, pedir reenvio de recibo) SHALL gerar um `AuditLog` com `userId` do atendente, `action`,
`entity`, `entityId` e IP. Os logs de aplicação SHALL NOT conter e-mail, nome, IP completo, texto do chamado nem
tokens.

#### Scenario: Leitura de contexto é auditada
- **WHEN** o SUPPORT abre o contexto do cliente
- **THEN** existe um `AuditLog` com o `userId` do atendente e o `entityId` do chamado

#### Scenario: Ação de suporte é auditada
- **WHEN** o SUPPORT responde, adiciona nota ou muda a prioridade
- **THEN** cada ação grava um `AuditLog` próprio

#### Scenario: Sem PII em log
- **WHEN** uma resposta falha no envio de e-mail
- **THEN** a linha de log não contém o e-mail do cliente nem o texto da mensagem

### Requirement: Chamado por e-mail só após a decisão de provedor
O sistema SHALL NOT receber chamados por e-mail antes de a decisão #161 definir um provedor com recebimento oficial;
até lá os canais são o formulário e o painel.

#### Scenario: Sem canal de entrada por e-mail
- **WHEN** a change é implementada sem a decisão #161
- **THEN** não existe rota, job nem leitor de caixa de e-mail que crie `SupportTicket`

### Requirement: Emissão fiscal bloqueada e recibo interno condicionado
O sistema SHALL NOT emitir NF-e nem NFS-e enquanto a decisão fiscal não existir. Se o dono confirmar, o sistema
SHALL gerar um recibo/comprovante interno de um `Payment`, rotulado "sem valor fiscal", gerado e reenviado por
e-mail somente pelo ADMIN; o SUPPORT SHALL poder apenas pedir o reenvio, sem ver valores.

#### Scenario: Sem rota de emissão fiscal
- **WHEN** a change é implementada
- **THEN** não existe rota nem serviço que emita nota fiscal

#### Scenario: Recibo só pelo ADMIN
- **GIVEN** que o recibo interno foi confirmado pelo dono
- **WHEN** um SUPPORT tenta gerar ou reenviar o recibo diretamente
- **THEN** a resposta é 403; o pedido de reenvio feito pelo SUPPORT fica registrado e auditado para o ADMIN atender

#### Scenario: Rótulo no recibo
- **WHEN** o ADMIN gera o recibo de um `Payment` do usuário
- **THEN** o documento e o e-mail contêm o texto "sem valor fiscal"
