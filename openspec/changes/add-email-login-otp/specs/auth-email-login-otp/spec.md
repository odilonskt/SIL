## ADDED Requirements

### Requirement: Login por senha sem TOTP exige código enviado ao e-mail
O sistema SHALL, quando a senha estiver correta e a conta não tiver TOTP ativo, NÃO emitir sessão nem cookie de sessão; SHALL gerar um código de 6 dígitos, guardar somente o hash no Redis (TTL 10 minutos), enviar o código ao e-mail da conta por `MailService` e responder `{ requires2FA: true, method: 'email', pendingToken }`.

#### Scenario: Senha correta sem TOTP
- **WHEN** `POST /auth/login` recebe e-mail e senha corretos de uma conta sem TOTP
- **THEN** a resposta traz `method: 'email'` e `pendingToken`, não define o cookie de sessão, `MailService.sendLoginCodeEmail` é chamado exatamente 1 vez e o corpo da resposta não contém o código

#### Scenario: Código nunca persiste nem vaza
- **WHEN** o código é gerado
- **THEN** o valor no Redis é um hash (não os 6 dígitos), e o código não aparece em nenhuma chamada de log nem na resposta

### Requirement: Quem tem TOTP usa só o TOTP
O sistema SHALL manter o fluxo TOTP atual para contas com `twoFactorEnabled`, respondendo `method: 'totp'`, e NÃO SHALL enviar e-mail de código nesses logins.

#### Scenario: Conta com TOTP
- **WHEN** `POST /auth/login` recebe credenciais corretas de uma conta com TOTP
- **THEN** a resposta traz `method: 'totp'`, `sendLoginCodeEmail` não é chamado e nada é gravado em `auth:login-otp:*`

### Requirement: Verificação do código conclui o login
O sistema SHALL, em `POST /auth/2fa/login` com `method: 'email'`, comparar o código com o hash usando `shared/crypto/timing-safe-equal.ts`, emitir a sessão só em caso de acerto e apagar o código ao acertar (uso único).

#### Scenario: Código correto
- **WHEN** `POST /auth/2fa/login` recebe o `pendingToken` e o código correto dentro do TTL
- **THEN** responde 200 com o cookie de sessão e o código deixa de existir no Redis

#### Scenario: Código errado
- **WHEN** o código enviado não confere
- **THEN** responde 401 sem cookie de sessão

#### Scenario: Reuso após sucesso
- **WHEN** o mesmo código (e o mesmo `pendingToken`) é enviado de novo depois de um login concluído
- **THEN** responde 401 sem cookie de sessão

#### Scenario: Código expirado
- **WHEN** o código é enviado após 10 minutos da emissão
- **THEN** responde 401 sem cookie de sessão

#### Scenario: Esgotamento de tentativas
- **WHEN** 5 códigos errados são enviados para o mesmo login e depois o código correto
- **THEN** o código correto também responde 401 (o código foi invalidado) e `LOGIN_OTP_FAILED` é registrado

### Requirement: O código pertence ao usuário do pendingToken
O sistema SHALL validar o código somente contra o usuário contido no `pendingToken`, nunca contra um identificador enviado pelo cliente.

#### Scenario: Token de A com código de B
- **WHEN** o `pendingToken` do usuário A é enviado com o código válido emitido para o usuário B
- **THEN** responde 401 e o código de B continua válido para B

### Requirement: Reenvio com cooldown e limite
O sistema SHALL oferecer `POST /auth/2fa/email/resend`, que reenvia um novo código (invalidando o anterior) no máximo 3 vezes por login e com intervalo mínimo de 60 segundos, e SHALL responder de forma idêntica exista ou não um login pendente válido.

#### Scenario: Reenvio dentro do cooldown
- **WHEN** o reenvio é pedido menos de 60 s após o último envio
- **THEN** nenhum e-mail novo é enviado e o código anterior continua válido

#### Scenario: Reenvio após o cooldown
- **WHEN** o reenvio é pedido após 60 s e há menos de 3 reenvios
- **THEN** 1 e-mail novo é enviado e o código anterior deixa de valer

#### Scenario: Limite de reenvios
- **WHEN** o quarto reenvio é pedido para o mesmo login
- **THEN** nenhum e-mail é enviado

#### Scenario: Resposta sem diferença
- **WHEN** o reenvio é pedido com `pendingToken` inválido ou expirado
- **THEN** o status e o corpo são iguais aos de um pedido válido e nenhum e-mail é enviado

### Requirement: Login social também exige o código
O sistema SHALL, para Google, Microsoft e Meta (inclusive conta nova criada pelo OAuth), NÃO emitir sessão no callback; SHALL gerar o mesmo `pendingToken` e código, gravar o token em cookie `httpOnly` `login_pending` (`SameSite=Lax`, path `/auth`, vida curta) e redirecionar para `${FRONTEND_URL}/login/verificar`, sem token na URL. Contas com TOTP SHALL seguir o contrato de `fix-oauth-account-takeover` (cookie de 5 min e `?requires2fa=1`), a confirmar na ordem de execução.

#### Scenario: Callback OAuth de conta existente sem TOTP
- **WHEN** o callback OAuth conclui com sucesso
- **THEN** a resposta é um redirect para `/login/verificar`, define `login_pending` com `HttpOnly`, não define o cookie de sessão, a URL de `Location` não contém o token e 1 e-mail de código é enviado

#### Scenario: Cadastro novo via OAuth
- **WHEN** o callback cria um usuário novo
- **THEN** não há cookie de sessão antes do código e o código é enviado ao e-mail do perfil

#### Scenario: Verificação usando o cookie
- **WHEN** `POST /auth/2fa/login` chega sem `pendingToken` no corpo, com o cookie `login_pending` e o código correto
- **THEN** responde 200 com o cookie de sessão

### Requirement: Falha de envio fecha o login
O sistema SHALL, se o envio do código falhar, não concluir o login, responder 503 genérico e não conceder sessão, sem registrar e-mail, código ou dado pessoal em log.

#### Scenario: MailService falha
- **WHEN** `sendLoginCodeEmail` lança erro durante `POST /auth/login` com credenciais corretas
- **THEN** responde 503, sem cookie de sessão e sem `pendingToken` utilizável, e os logs não contêm o e-mail nem o código

### Requirement: Chave de rollback e limites
O sistema SHALL declarar `AUTH_EMAIL_OTP_ENABLED` no schema Zod (padrão `true`); com `false`, o login sem TOTP volta ao comportamento anterior. Verificação e reenvio SHALL ter throttle mais estrito que o padrão e registrar `LOGIN_OTP_SENT` e `LOGIN_OTP_FAILED` via `logAuthEvent`.

#### Scenario: Flag desligada
- **WHEN** `AUTH_EMAIL_OTP_ENABLED=false` e a senha está correta, sem TOTP
- **THEN** a sessão é emitida como antes e nenhum e-mail de código é enviado

#### Scenario: Flag ausente
- **WHEN** a variável não está definida
- **THEN** o valor efetivo é `true`

#### Scenario: Auditoria
- **WHEN** um código é enviado e depois errado
- **THEN** existem eventos `LOGIN_OTP_SENT` e `LOGIN_OTP_FAILED` para o usuário

### Requirement: Passo de código acessível no frontend
O frontend SHALL exibir o passo de código (campo de 6 dígitos com `autocomplete="one-time-code"` e `inputMode="numeric"`, e-mail mascarado, reenvio com contagem regressiva, erro anunciado a leitores de tela) no login por senha e na rota `/login/verificar`, com textos nos 7 idiomas (`ar`, `en`, `es`, `ja`, `ko`, `pt`, `zh`).

#### Scenario: Login por senha com código
- **WHEN** a API responde `method: 'email'`
- **THEN** o formulário mostra o campo de código com e-mail mascarado `m***@dominio` e o botão de reenvio desabilitado durante os 60 s

#### Scenario: Chaves de tradução
- **WHEN** o teste de mensagens compara os 7 arquivos de `messages/`
- **THEN** todas as chaves novas existem em todos os idiomas
