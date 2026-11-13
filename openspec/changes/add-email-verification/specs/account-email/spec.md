# Spec Delta

## Purpose

Garantir que o e-mail de uma conta seja único sem diferença de caixa, provado pelo dono antes da primeira sessão, e que o cadastro não revele se um e-mail já existe.

## ADDED Requirements

### Requirement: E-mail normalizado em toda entrada
O backend SHALL aplicar `trim().toLowerCase()` ao e-mail recebido em `RegisterDto`, `LoginDto`, `ForgotPasswordDto`, no `OAuthProfile` tratado por `oauthLogin` e no `/vincular` do Telegram, antes de qualquer busca ou gravação em `User.email`.

#### Scenario: Variação de caixa resolve para a mesma conta
- **WHEN** existe o usuário `ana@x.com` e chega `POST /auth/login` com `" Ana@X.com "` e a senha correta
- **THEN** o login encontra esse usuário

#### Scenario: Cadastro com variação de caixa não cria segunda conta
- **WHEN** existe `ana@x.com` e chega `POST /auth/register` com `ANA@x.com`
- **THEN** `user.create` não é chamado e a resposta é a mesma de um e-mail novo

#### Scenario: OAuth usa o e-mail normalizado
- **WHEN** `oauthLogin` recebe um perfil com `email: "Ana@X.com"`
- **THEN** a busca e a criação de usuário usam `ana@x.com`

### Requirement: Migration normaliza sem destruir
A migration `normalize_user_email` SHALL colocar `User.email` em minúsculas e sem espaços nas pontas e SHALL abortar sem alterar nenhuma linha se dois usuários colidirem depois da normalização, informando só a quantidade de colisões.

#### Scenario: Sem colisão
- **WHEN** o banco tem `Ana@x.com` e `bob@y.com`
- **THEN** depois do `migrate deploy` existem `ana@x.com` e `bob@y.com`

#### Scenario: Com colisão
- **WHEN** o banco tem `Ana@x.com` e `ana@x.com`
- **THEN** o `migrate deploy` falha, nenhuma linha muda e a mensagem não contém endereço de e-mail

### Requirement: Cadastro com resposta única e sem sessão
`POST /auth/register` SHALL responder `202` com o mesmo corpo para e-mail novo e já cadastrado, sem `Set-Cookie` e sem criar `Session`. Para e-mail novo SHALL criar o usuário com `emailVerifiedAt` nulo e sem plano e enviar o e-mail de verificação. Para e-mail existente SHALL enviar o aviso "você já tem conta". O envio SHALL acontecer sem `await` na resposta, e `P2002` SHALL ser tratado como e-mail existente.

#### Scenario: E-mail novo
- **WHEN** chega `POST /auth/register` com e-mail inédito
- **THEN** a resposta é `202` com a mensagem genérica, o usuário é criado sem `emailVerifiedAt`, `assignFreePlan` não é chamado, `session.create` não é chamado e `sendEmailVerificationEmail` é chamado com um link `${FRONTEND_URL}/verify-email?token=`

#### Scenario: E-mail já cadastrado
- **WHEN** chega `POST /auth/register` com e-mail existente
- **THEN** a resposta tem o mesmo status e corpo do cenário anterior, nada é criado e `sendAccountExistsEmail` é chamado

#### Scenario: Corrida no cadastro
- **WHEN** `user.create` lança `P2002`
- **THEN** a resposta é a mesma `202` genérica, nunca `500`

#### Scenario: Falha no envio não muda a resposta
- **WHEN** o envio do e-mail rejeita
- **THEN** a resposta continua `202` e o erro vai para o log sem o endereço de e-mail

### Requirement: Verificação por link
`POST /auth/verify-email` SHALL aceitar um JWT com `purpose: 'email-verify'`, dentro da validade de 24 h e cujo `email` seja o e-mail atual do usuário `sub`. Com token válido SHALL preencher `emailVerifiedAt` (se nulo), atribuir o plano FREE se o usuário não tiver assinatura e responder `200` sem abrir sessão. Com token inválido SHALL responder `400 Link inválido ou expirado`.

#### Scenario: Link válido
- **WHEN** chega um token válido de um usuário não verificado
- **THEN** `emailVerifiedAt` é preenchido, `assignFreePlan` é chamado uma vez e nenhuma sessão é criada

#### Scenario: Link usado de novo
- **WHEN** chega o mesmo token depois da verificação
- **THEN** a resposta é `200`, `emailVerifiedAt` não muda e `assignFreePlan` não é chamado de novo

#### Scenario: Token de outro propósito, vencido ou de e-mail antigo
- **WHEN** chega um token `2fa-pending`, um token vencido ou um token cujo `email` difere do e-mail atual do usuário
- **THEN** a resposta é `400` e nada é gravado

### Requirement: Sem sessão para e-mail não verificado
`login`, `completeTwoFactorLogin` e `oauthLogin` SHALL recusar a sessão de usuário com `emailVerifiedAt` nulo depois de validar a credencial, devolvendo `{ requiresEmailVerification: true }`, e SHALL reenviar o link no máximo uma vez a cada 5 minutos por usuário.

#### Scenario: Senha correta, e-mail não verificado
- **WHEN** um usuário com `emailVerifiedAt` nulo faz login com a senha correta
- **THEN** a resposta é `{ requiresEmailVerification: true }`, `session.create` não é chamado e o link é enviado

#### Scenario: Senha errada, e-mail não verificado
- **WHEN** o mesmo usuário erra a senha
- **THEN** a resposta é `401 Credenciais inválidas` e nenhum e-mail é enviado

#### Scenario: Reenvio limitado
- **WHEN** o usuário não verificado acerta a senha duas vezes em menos de 5 minutos
- **THEN** o link é enviado só na primeira vez e as duas respostas são iguais

#### Scenario: OAuth de conta não verificada
- **WHEN** `oauthLogin` cria ou encontra um usuário com `emailVerifiedAt` nulo (perfil `MICROSOFT` ou `META`)
- **THEN** nenhuma sessão é emitida e o link é enviado

#### Scenario: Conta verificada entra normalmente
- **WHEN** um usuário com `emailVerifiedAt` preenchido faz login com a senha correta
- **THEN** o fluxo segue igual ao de hoje (2FA, se ativo, ou sessão)
