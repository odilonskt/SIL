# Spec Delta

## Purpose

Define quando um login social (Google, Microsoft, Meta) pode entrar numa conta existente, garante que o segundo fator vale também no login social e que o fluxo OAuth é protegido contra login CSRF.

## ADDED Requirements

### Requirement: Vínculo por e-mail exige e-mail verificado nas duas pontas
`AuthService.oauthLogin` SHALL vincular um login OAuth novo (provedor + id do provedor ainda sem `OAuthAccount`) a um usuário existente com o mesmo e-mail somente se o `OAuthProfile` tiver `emailVerified === true` e o usuário tiver `emailVerifiedAt` não nulo. Em qualquer outro caso SHALL lançar `UnauthorizedException('Credenciais inválidas')` sem criar `OAuthAccount`, sem criar sessão e sem gravar evento `LOGIN`.

#### Scenario: Pré-sequestro por senha é bloqueado
- **WHEN** existe um usuário com senha e `emailVerifiedAt` nulo para `vitima@x.com` e `oauthLogin` recebe um perfil `GOOGLE` com esse e-mail e `emailVerified: true`
- **THEN** lança `UnauthorizedException`, `oAuthAccount.create` e `session.create` não são chamados

#### Scenario: Provedor que não afirma verificação nunca vincula
- **WHEN** existe um usuário com `emailVerifiedAt` preenchido e `oauthLogin` recebe um perfil `MICROSOFT` ou `META` com o mesmo e-mail (`emailVerified: false`)
- **THEN** lança `UnauthorizedException` e nenhum vínculo é criado

#### Scenario: Vínculo permitido quando as duas pontas são verificadas
- **WHEN** existe um usuário com `emailVerifiedAt` preenchido e `oauthLogin` recebe um perfil `GOOGLE` com o mesmo e-mail e `emailVerified: true`
- **THEN** o `OAuthAccount` é criado para esse usuário e a sessão é emitida

#### Scenario: Conta já vinculada continua entrando
- **WHEN** já existe `OAuthAccount` para o par provedor + id do provedor
- **THEN** o login segue para esse usuário sem consultar o e-mail do perfil

#### Scenario: Conta nova nasce verificada só se o provedor afirmou
- **WHEN** `oauthLogin` cria um usuário novo a partir de um perfil `GOOGLE` com `emailVerified: true`
- **THEN** o usuário é criado com `emailVerifiedAt` preenchido
- **AND** a partir de um perfil `META` ou `MICROSOFT` o usuário é criado com `emailVerifiedAt` nulo

### Requirement: Strategies informam se o provedor afirmou e-mail verificado
`GoogleStrategy`, `MicrosoftStrategy` e `FacebookStrategy` SHALL preencher `OAuthProfile.emailVerified`. O Google SHALL usar o `email_verified` do perfil; Microsoft e Meta SHALL sempre informar `false`.

#### Scenario: Perfil do Google com e-mail verificado
- **WHEN** `GoogleStrategy.validate` recebe um perfil com `emails[0].verified === true`
- **THEN** o `OAuthProfile` entregue ao `done` tem `emailVerified: true`

#### Scenario: Perfil do Google sem verificação ou ausente
- **WHEN** `emails[0].verified` é `false` ou `undefined`
- **THEN** `emailVerified` é `false`

#### Scenario: Microsoft e Meta
- **WHEN** `MicrosoftStrategy.validate` ou `FacebookStrategy.validate` recebe qualquer perfil
- **THEN** `emailVerified` é `false`

### Requirement: Redefinir a senha prova a posse do e-mail
`AuthService.resetPassword` SHALL gravar `emailVerifiedAt` do usuário quando estiver nulo e, nesse caso, SHALL apagar todos os `OAuthAccount` do usuário, tudo na mesma `$transaction` que já grava a senha e apaga as sessões.

#### Scenario: Primeira prova de posse
- **WHEN** `resetPassword` roda com um token válido de um usuário com `emailVerifiedAt` nulo
- **THEN** a mesma `$transaction` grava a senha, grava `emailVerifiedAt`, chama `oAuthAccount.deleteMany` para o usuário e apaga as sessões

#### Scenario: Conta já verificada
- **WHEN** `resetPassword` roda para um usuário com `emailVerifiedAt` já preenchido
- **THEN** os `OAuthAccount` do usuário não são apagados

### Requirement: Login social exige o segundo fator
`AuthService.oauthLogin` SHALL, quando o usuário resolvido tem `twoFactorEnabled`, devolver `{ requires2FA: true, pendingToken }` sem emitir sessão e sem gravar `LOGIN`, usando o mesmo desafio do login por senha. O callback SHALL entregar o `pendingToken` somente em cookie `httpOnly` e redirecionar para `${FRONTEND_URL}/login?requires2fa=1`. `POST /auth/2fa/login` SHALL aceitar o `pendingToken` do cookie quando o corpo não o traz.

#### Scenario: Usuário com 2FA entra por Google
- **WHEN** `oauthLogin` resolve um usuário com `twoFactorEnabled: true`
- **THEN** o retorno tem `requires2FA: true` e `pendingToken` com `purpose: '2fa-pending'`, e `session.create` não é chamado

#### Scenario: Callback do login social com 2FA
- **WHEN** o callback recebe esse retorno
- **THEN** a resposta é um redirect 302 para `${FRONTEND_URL}/login?requires2fa=1`, define o cookie `httpOnly` com o `pendingToken`, não define `access_token` e a URL do `Location` não contém o token

#### Scenario: Concluir o 2FA usando o cookie
- **WHEN** `POST /auth/2fa/login` chega só com `code` válido e o cookie do `pendingToken`
- **THEN** a resposta é 200, define `access_token` e apaga o cookie do `pendingToken`

#### Scenario: Usuário sem 2FA
- **WHEN** `oauthLogin` resolve um usuário com `twoFactorEnabled: false`
- **THEN** a sessão é emitida e o callback redireciona para `${FRONTEND_URL}/dashboard` com `access_token`, como hoje

### Requirement: Fluxo OAuth protegido por state e PKCE
As strategies do Google e da Microsoft SHALL enviar `state` e `code_challenge` com método `S256`; a da Meta SHALL enviar `state`. O `state` e o verifier SHALL ficar num cookie `httpOnly` do navegador que iniciou o fluxo e ser conferidos (tempo constante) e descartados no callback. Callback sem cookie, ou com `state` diferente do cookie, SHALL responder 401 sem criar usuário, vínculo nem sessão.

#### Scenario: Início do fluxo Google
- **WHEN** `GET /auth/google` é chamado
- **THEN** a resposta é um redirect cuja URL tem os parâmetros `state`, `code_challenge` e `code_challenge_method=S256`, com `Set-Cookie` `httpOnly` para o cookie do fluxo

#### Scenario: Início do fluxo Meta
- **WHEN** `GET /auth/meta` é chamado
- **THEN** a URL do redirect tem `state` e o cookie do fluxo é definido

#### Scenario: Callback forjado sem o cookie do navegador
- **WHEN** o callback é chamado com `state` e `code` mas sem o cookie do fluxo
- **THEN** a resposta é 401 e nenhum `User`, `OAuthAccount` ou `Session` é criado

#### Scenario: State diferente do cookie
- **WHEN** o callback traz um `state` diferente do guardado no cookie
- **THEN** a resposta é 401 e nenhum registro é criado

#### Scenario: State é de uso único
- **WHEN** um callback válido é concluído e a mesma URL de callback é repetida sem o cookie (que foi apagado)
- **THEN** a segunda chamada responde 401

### Requirement: Recusa do serviço volta ao frontend sem expor JSON
Quando `oauthLogin` lançar `UnauthorizedException` no callback, o controller SHALL redirecionar para `${FRONTEND_URL}/login?error=oauth_unavailable`, sem definir `access_token`.

#### Scenario: Vínculo não permitido no callback
- **WHEN** o callback chama `oauthLogin` e ele recusa o vínculo
- **THEN** a resposta é 302 para `${FRONTEND_URL}/login?error=oauth_unavailable` e não há `Set-Cookie` de `access_token`
