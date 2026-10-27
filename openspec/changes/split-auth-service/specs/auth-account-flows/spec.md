# Spec Delta

## Purpose

Fixa o comportamento de cadastro, login, OAuth, sessão, senha e perfil que a divisão de `AuthService` deve preservar, e a estabilidade da superfície pública do módulo `auth`.

## ADDED Requirements

### Requirement: A superfície pública do módulo auth não muda
`AuthService` SHALL continuar exportado por `AuthModule` com os mesmos métodos públicos e assinaturas (`login`, `completeTwoFactorLogin`, `disableTwoFactor`, `register`, `oauthLogin`, `logout`, `isSessionActive`, `validateUser`, `updateProfile`, `updateAvatar`, `removeAvatar`, `forgotPassword`, `resetPassword`, `changePassword`), e `AuthController` SHALL expor exatamente as mesmas rotas, métodos HTTP e guardas. Nenhum módulo que importa `AuthModule` SHALL precisar de alteração.

#### Scenario: Tabela de rotas inalterada
- **WHEN** se lê a metadata de rotas do `AuthController` (caminho, método HTTP, `@Public`, guardas e papéis) antes e depois da divisão
- **THEN** as duas leituras são idênticas

#### Scenario: Métodos públicos da fachada
- **WHEN** se inspeciona `AuthService` depois da divisão
- **THEN** cada método da lista existe com a mesma aridade e devolve o mesmo formato de resposta de antes

#### Scenario: Aplicação sobe com os consumidores existentes
- **WHEN** o módulo da aplicação é compilado com `AuthModule`, `JwtStrategy` e `ProductsModule`
- **THEN** a injeção de dependências resolve sem erro e `JwtStrategy` continua usando `AuthService.isSessionActive`

### Requirement: Cada responsabilidade vive em um único service, sem dependência circular
Login e 2FA, criação de conta, sessão, senha, perfil e auditoria SHALL ficar cada um em seu próprio service, e `AuthService` SHALL conter apenas delegação. `SessionService` e `AuthAuditService` SHALL NOT depender de nenhum outro service do módulo.

#### Scenario: Fachada sem lógica
- **WHEN** se lê `auth.service.ts` depois da divisão
- **THEN** cada método só delega a um dos novos services, sem acessar `PrismaService` diretamente

#### Scenario: Sem ciclo
- **WHEN** o módulo é compilado
- **THEN** nenhuma dependência circular é reportada pelo Nest

### Requirement: Login e segundo fator preservam seus resultados
O login SHALL manter as mesmas respostas e efeitos de antes da divisão: a mesma mensagem 401 para usuário inexistente e senha errada, 2FA com token pendente em vez de sessão, e resultado sem `password` nem `twoFactorSecret`. Um login de IP ou user-agent nunca visto SHALL gravar `NEW_DEVICE_LOGIN` e avisar por e-mail, sem que uma falha do e-mail impeça o login.

#### Scenario: Mesma resposta para usuário inexistente e senha errada
- **WHEN** o login falha por e-mail desconhecido e depois por senha errada
- **THEN** as duas respostas são `UnauthorizedException` com a mesma mensagem

#### Scenario: Hash legado é atualizado
- **WHEN** o login tem sucesso com um usuário cujo hash de senha é de formato legado
- **THEN** o hash é regravado no formato atual

#### Scenario: Conta com 2FA
- **WHEN** a senha confere para uma conta com `twoFactorEnabled`
- **THEN** nenhuma sessão é criada e o resultado traz `requires2FA` e `pendingToken`

#### Scenario: Token pendente com outro propósito
- **WHEN** `completeTwoFactorLogin` recebe um token cujo `purpose` não é `2fa-pending`
- **THEN** lança `UnauthorizedException`

#### Scenario: Falha no e-mail de novo dispositivo
- **WHEN** o envio do e-mail falha num login de dispositivo novo
- **THEN** o login conclui com sucesso e o erro é apenas registrado em log

#### Scenario: Desativar 2FA exige a senha
- **WHEN** `disableTwoFactor` recebe senha incorreta
- **THEN** lança `UnauthorizedException` e o 2FA não é desativado

### Requirement: Cadastro e OAuth preservam papel, plano, auditoria e sessão
`register` SHALL criar o usuário sempre com papel `USER`, senha só como hash, plano gratuito, auditoria `USER_CREATED` e sessão, e responder 409 para e-mail já cadastrado. `oauthLogin` SHALL recusar perfil sem e-mail e, nos demais casos, reutilizar a conta OAuth vinculada, vincular o provedor a um usuário existente de mesmo e-mail ou criar um usuário novo.

#### Scenario: Registro com sucesso
- **WHEN** `register` recebe e-mail novo
- **THEN** o valor gravado em `password` não é a senha em texto puro, o papel é `USER`, `assignFreePlan` é chamado, `USER_CREATED` é gravado e uma sessão é criada

#### Scenario: Registro com e-mail existente
- **WHEN** `register` recebe um e-mail já cadastrado
- **THEN** lança `ConflictException` e nada é criado

#### Scenario: OAuth sem e-mail
- **WHEN** o perfil do provedor não traz e-mail
- **THEN** lança `UnauthorizedException` sem criar usuário nem conta OAuth

#### Scenario: OAuth com conta já vinculada
- **WHEN** o par provedor e id da conta já existe
- **THEN** o usuário vinculado é usado, nenhum usuário novo é criado, `LOGIN` é gravado e o plano gratuito não é atribuído de novo

#### Scenario: OAuth com e-mail de usuário existente
- **WHEN** o par provedor e id não existe mas o e-mail já pertence a um usuário
- **THEN** a conta OAuth é vinculada a esse usuário, sem criar outro

#### Scenario: OAuth com usuário novo
- **WHEN** nem a conta OAuth nem o e-mail existem
- **THEN** o usuário é criado com papel `USER`, o plano gratuito é atribuído e `USER_CREATED` é gravado

### Requirement: Sessão preservada
Toda sessão emitida SHALL seguir a capability `session-issuance` (token único por emissão com `jti`, validade de 7 dias, hash SHA-256 do token gravado em `Session.token`). `isSessionActive` SHALL aceitar apenas sessão cujo hash existe e não expirou. `logout` SHALL limpar o cookie `access_token` com `httpOnly`, `sameSite: 'strict'` e `secure` apenas em produção, e apagar a sessão do token informado, e SHALL apagar nada quando não há token.

#### Scenario: Hash gravado, não o token
- **WHEN** uma sessão é emitida
- **THEN** o valor gravado em `Session.token` é o SHA-256 em hexadecimal do token devolvido, e o hash de um valor conhecido é igual ao de antes da divisão

#### Scenario: Logout com token
- **WHEN** `logout` recebe o token do cookie
- **THEN** `session.deleteMany` é chamado com o hash desse token e o cookie é limpo com as três opções

#### Scenario: Logout sem token
- **WHEN** `logout` é chamado sem token
- **THEN** o cookie é limpo e nenhuma sessão é apagada

### Requirement: Recuperação e troca de senha preservam segurança e revogação
A recuperação de senha SHALL não revelar se um e-mail existe e SHALL guardar só o hash do token de reset. `resetPassword` SHALL trocar a senha e revogar todas as sessões na mesma transação. `changePassword` SHALL revogar as outras sessões preservando a atual e avisar por e-mail.

#### Scenario: E-mail inexistente
- **WHEN** `forgotPassword` recebe um e-mail que não existe
- **THEN** devolve a mesma mensagem que devolve para um e-mail existente, sem criar token nem enviar e-mail

#### Scenario: Token de reset gravado como hash
- **WHEN** `forgotPassword` gera um token para um usuário ativo
- **THEN** o valor gravado em `tokenHash` não é o token presente no link do e-mail, e os tokens anteriores do usuário são apagados na mesma transação

#### Scenario: Falha no e-mail de reset
- **WHEN** o envio do e-mail de redefinição falha
- **THEN** a resposta continua a mensagem genérica e o evento `PASSWORD_RESET_REQUESTED` é gravado

#### Scenario: Token inválido, usado ou expirado
- **WHEN** `resetPassword` recebe um token inexistente, já usado ou expirado
- **THEN** lança `BadRequestException` e nada é alterado

#### Scenario: Reset bem-sucedido revoga tudo na mesma transação
- **WHEN** `resetPassword` conclui
- **THEN** uma única `$transaction` contém a troca da senha, a marcação do token, a remoção dos demais tokens e `session.deleteMany` de todas as sessões do usuário, e `PASSWORD_RESET_COMPLETED` é gravado depois

#### Scenario: Conta inativa no esquecimento de senha
- **WHEN** `forgotPassword` recebe o e-mail de uma conta inativa
- **THEN** devolve a mensagem genérica sem gerar token nem enviar e-mail

#### Scenario: Senha atual incorreta ou conta sem senha
- **WHEN** `changePassword` recebe senha atual incorreta, ou a conta não tem senha (OAuth)
- **THEN** lança `UnauthorizedException` no primeiro caso e `BadRequestException` no segundo, sem alterar nada

#### Scenario: Troca de senha preserva a sessão atual
- **WHEN** `changePassword` conclui com o token da sessão atual
- **THEN** `session.deleteMany` exclui o hash desse token e remove as demais sessões do usuário

### Requirement: Perfil e avatar preservam seus efeitos
`validateUser` SHALL devolver o usuário sem `password` nem `twoFactorSecret` e responder 401 se ele não existir. `updateAvatar` SHALL gravar o novo arquivo antes de apagar o antigo e `removeAvatar` SHALL zerar `imageUrl` e apagar o arquivo anterior. `updateProfile` SHALL atualizar somente `bio`, `phone` e `website` do próprio usuário (`userId` do token).

#### Scenario: Usuário inexistente
- **WHEN** `validateUser` recebe um id que não existe
- **THEN** lança `UnauthorizedException`

#### Scenario: Troca de avatar
- **WHEN** `updateAvatar` recebe uma imagem nova e o perfil já tinha uma
- **THEN** o novo arquivo é salvo, o perfil aponta para ele e só então o arquivo antigo é apagado

#### Scenario: Atualização de perfil
- **WHEN** `updateProfile` é chamado para o usuário A
- **THEN** o `upsert` usa `userId = A` e grava apenas `bio`, `phone` e `website`
