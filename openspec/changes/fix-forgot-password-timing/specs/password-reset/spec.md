## ADDED Requirements

### Requirement: O pedido de redefinição responde sem aguardar trabalho dependente da existência da conta
`AuthService.forgotPassword` SHALL resolver sem aguardar a transação do token, o enfileiramento do e-mail nem o log
de auditoria, de modo que e-mail cadastrado e não cadastrado tenham o mesmo trabalho aguardado (uma consulta de
usuário) e a mesma resposta.

#### Scenario: Conta existente com envio lento
- **WHEN** o e-mail pertence a um usuário ativo e `MailService.sendPasswordResetEmail` e a transação do token demoram a resolver
- **THEN** `forgotPassword` resolve com a mensagem genérica antes de elas terminarem

#### Scenario: Conta inexistente ou inativa
- **WHEN** o e-mail não existe ou a conta está inativa
- **THEN** resolve com a mesma mensagem e não grava token nem envia e-mail

### Requirement: Falha no trabalho em segundo plano não altera a resposta
Uma falha ao gravar o token, enfileirar o e-mail ou registrar a auditoria SHALL ser apenas registrada em log e SHALL NOT
mudar a resposta nem gerar rejeição não tratada.

#### Scenario: Falha ao gravar o token
- **WHEN** a transação do token rejeita
- **THEN** a resposta é a mesma mensagem genérica, o e-mail não é enfileirado e o erro é logado

#### Scenario: Conta existente, caminho feliz
- **WHEN** tudo funciona
- **THEN** em segundo plano o token anterior é apagado, um novo é gravado só como hash, e o e-mail com o link é enfileirado
