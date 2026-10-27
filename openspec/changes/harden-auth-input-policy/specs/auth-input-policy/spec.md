# Spec Delta

## Purpose

Garante que cadastro, login e redefinição de senha não revelam, por resposta nem por tempo, se um e-mail está cadastrado; que senhas novas têm tamanho entre 10 e 128 caracteres; e que e-mails são limitados por conta, não só por IP.

## ADDED Requirements

### Requirement: Cadastro com resposta única
`POST /auth/register` SHALL responder `202` com o mesmo corpo para e-mail novo e para e-mail já cadastrado, sem definir cookie de sessão e sem chamar `session.create`. Nos dois casos `AuthService.register` SHALL calcular o hash da senha uma vez e disparar o mesmo e-mail sem aguardar o envio. Violação de unicidade (`P2002`) na criação SHALL ser tratada como e-mail já cadastrado.

#### Scenario: E-mail novo
- **WHEN** `register` recebe um e-mail que não existe
- **THEN** o usuário é criado, o plano gratuito é atribuído, a resposta é `202` com a mensagem genérica, não há `Set-Cookie` e `session.create` não é chamado

#### Scenario: E-mail já cadastrado
- **WHEN** `register` recebe um e-mail que já existe
- **THEN** nenhum usuário é criado, e a resposta tem o mesmo status e o mesmo corpo do caso anterior

#### Scenario: Mesmo trabalho nos dois caminhos
- **WHEN** `register` roda para e-mail novo e depois para e-mail existente
- **THEN** em ambos `hashPassword` é chamado exatamente uma vez e o envio do e-mail é chamado exatamente uma vez com o mesmo modelo

#### Scenario: Envio de e-mail pendente
- **WHEN** o envio do e-mail nunca resolve
- **THEN** `register` ainda resolve com a resposta genérica

#### Scenario: Corrida no mesmo e-mail
- **WHEN** `user.create` rejeita com o código `P2002`
- **THEN** `register` resolve com a resposta genérica, sem erro 500

#### Scenario: Limite por e-mail no cadastro
- **WHEN** o mesmo e-mail faz o quarto pedido de cadastro dentro de uma hora
- **THEN** a resposta é a genérica, nenhum usuário é criado e nenhum e-mail é enviado

### Requirement: Login sem diferença de tempo por existência do e-mail
`AuthService.login` SHALL, quando o usuário não existe ou não tem senha, executar `verifyPassword` contra um hash Argon2 fictício (gerado uma vez, só em memória) antes de lançar `UnauthorizedException('Credenciais inválidas')`.

#### Scenario: E-mail inexistente
- **WHEN** `login` recebe um e-mail que não existe
- **THEN** `verifyPassword` é chamado com um hash que começa com `$argon2` e a resposta é 401 `Credenciais inválidas`

#### Scenario: Conta sem senha (só login social)
- **WHEN** `login` recebe o e-mail de um usuário com `password` nulo
- **THEN** `verifyPassword` é chamado com o hash fictício e a resposta é 401 `Credenciais inválidas`

#### Scenario: Senha errada de usuário existente
- **WHEN** `login` recebe a senha errada de um usuário existente
- **THEN** a resposta tem o mesmo status e a mesma mensagem dos dois casos anteriores

### Requirement: Esqueci a senha com resposta e tempo independentes da existência
`AuthService.forgotPassword` SHALL devolver a mesma mensagem genérica sem aguardar a criação do token nem o envio do e-mail, para e-mail existente, inexistente ou de conta inativa. Falha no trabalho em segundo plano SHALL ser registrada no log e não afetar a resposta.

#### Scenario: Envio pendente
- **WHEN** o envio do e-mail de redefinição nunca resolve para um usuário existente
- **THEN** `forgotPassword` resolve com a mensagem genérica

#### Scenario: Mesma resposta para os três casos
- **WHEN** `forgotPassword` recebe e-mail existente, inexistente e de conta inativa
- **THEN** as três respostas são idênticas

#### Scenario: Falha no segundo plano
- **WHEN** a transação do token ou o envio rejeita
- **THEN** o erro é registrado com `Logger.error` e a resposta já foi a genérica

#### Scenario: Limite por e-mail
- **WHEN** o mesmo e-mail faz o quarto pedido dentro de uma hora
- **THEN** a resposta é a genérica, nenhum token é criado e nenhum e-mail é enviado

### Requirement: Limite de tentativas de login por e-mail
`AuthService.login` SHALL contar as falhas por e-mail no Redis e, com 10 falhas em 15 minutos, SHALL responder 429 antes de verificar a senha, igual para e-mail existente ou não. Login bem-sucedido SHALL zerar o contador. A chave SHALL usar o SHA-256 do e-mail em minúsculas e sem espaços, nunca o e-mail em claro. Erro do Redis SHALL rejeitar a chamada.

#### Scenario: Décima primeira tentativa
- **WHEN** o mesmo e-mail acumula 10 falhas a partir de IPs diferentes
- **THEN** a tentativa seguinte, mesmo com a senha correta, responde 429 e não abre sessão

#### Scenario: E-mail inexistente também conta
- **WHEN** 10 tentativas falham para um e-mail que não existe
- **THEN** a seguinte responde 429, igual ao caso de e-mail existente

#### Scenario: Variação de caixa não contorna
- **WHEN** as falhas alternam `Ana@x.com` e `ana@x.com`
- **THEN** compartilham o mesmo contador

#### Scenario: Sem e-mail em claro no Redis
- **WHEN** o contador é gravado
- **THEN** a chave casa com `auth:login:fail:` seguido de 64 caracteres hexadecimais e não contém o e-mail

#### Scenario: Redis indisponível
- **WHEN** o serviço de contagem lança erro durante `login`
- **THEN** a chamada rejeita e `session.create` não é chamado

### Requirement: Senha nova entre 10 e 128 caracteres
`RegisterDto.password`, `ResetPasswordDto.password` e `ChangePasswordDto.newPassword` SHALL exigir de 10 a 128 caracteres. `LoginDto.password`, `ChangePasswordDto.currentPassword` e `DisableTwoFactorDto.password` SHALL aceitar no máximo 128 caracteres e SHALL NOT impor mínimo. Os DTOs de login, registro e esqueci-a-senha SHALL aceitar e-mail de no máximo 254 caracteres.

#### Scenario: Limites das senhas novas
- **WHEN** os três DTOs de senha nova são validados com 9, 10, 128 e 129 caracteres
- **THEN** 9 e 129 falham e 10 e 128 passam, em cada um dos três

#### Scenario: Senha antiga curta ainda entra
- **WHEN** `LoginDto` é validado com uma senha de 6 caracteres
- **THEN** a validação passa

#### Scenario: Senha gigante no login
- **WHEN** `POST /auth/login` recebe uma senha de 129 caracteres ou mais
- **THEN** a resposta é 400 e `verifyPassword` não é chamado

#### Scenario: Senha atual e senha do disable
- **WHEN** `ChangePasswordDto.currentPassword` ou `DisableTwoFactorDto.password` tem 129 caracteres
- **THEN** a validação falha

#### Scenario: E-mail longo
- **WHEN** um DTO de login, registro ou esqueci-a-senha traz e-mail com mais de 254 caracteres
- **THEN** a validação falha
