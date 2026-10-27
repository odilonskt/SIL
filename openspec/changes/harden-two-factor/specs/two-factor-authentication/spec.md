# Spec Delta

## Purpose

Garante que o segundo fator só pode ser reconfigurado por quem prova a identidade, que o passo de código resiste a força bruta e replay, e que o token intermediário e os códigos de backup só valem uma vez.

## ADDED Requirements

### Requirement: Iniciar a configuração não altera o 2FA em uso
`TwoFactorService.setup` SHALL gravar o segredo novo, criptografado, somente em `twoFactorPendingSecret`. SHALL NOT alterar `twoFactorEnabled` nem `twoFactorSecret`. `TwoFactorService.enable` SHALL validar o código contra `twoFactorPendingSecret`; sem segredo pendente SHALL responder 400, mesmo que exista `twoFactorSecret`.

#### Scenario: Setup com 2FA ativo não derruba o 2FA
- **WHEN** um usuário com `twoFactorEnabled: true` conclui `setup` com a reautenticação correta
- **THEN** o `user.update` grava só `twoFactorPendingSecret`, e `twoFactorEnabled` continua `true` e `twoFactorSecret` continua o antigo

#### Scenario: Enable promove o segredo pendente
- **WHEN** `enable` recebe um código válido para o segredo pendente
- **THEN** uma `$transaction` move o pendente para `twoFactorSecret`, limpa `twoFactorPendingSecret`, liga `twoFactorEnabled`, grava `twoFactorLastStep` e recria os códigos de backup

#### Scenario: Enable sem setup prévio
- **WHEN** `enable` roda para um usuário sem `twoFactorPendingSecret`
- **THEN** responde 400 e nada é alterado, mesmo com `twoFactorSecret` preenchido

#### Scenario: Os campos novos não vazam
- **WHEN** `GET /auth/me` devolve o usuário
- **THEN** o corpo não contém `twoFactorSecret`, `twoFactorPendingSecret` nem `twoFactorLastStep`

### Requirement: Reconfigurar o 2FA exige reautenticação
`POST /auth/2fa/setup` SHALL exigir `password` quando a conta tem senha e, quando `twoFactorEnabled` é `true`, também `code` (TOTP ou código de backup válido). Faltando o que é exigido SHALL responder 400; senha errada SHALL responder 401 `Senha incorreta`; código errado SHALL responder 401 `Código de verificação inválido`. Nesses casos SHALL NOT gravar nada.

#### Scenario: Cookie roubado sem a senha
- **WHEN** a rota é chamada só com a sessão e sem corpo
- **THEN** a resposta é 400 e `user.update` não é chamado

#### Scenario: Senha errada
- **WHEN** a rota é chamada com `password` incorreto
- **THEN** a resposta é 401 `Senha incorreta`, `user.update` não é chamado e a falha entra no contador do usuário

#### Scenario: 2FA ativo exige também o código
- **WHEN** um usuário com `twoFactorEnabled: true` envia a senha certa e nenhum `code`
- **THEN** a resposta é 400 e nada é gravado

#### Scenario: Reautenticação completa
- **WHEN** um usuário com `twoFactorEnabled: true` envia a senha certa e um `code` válido
- **THEN** a resposta traz `otpauthUrl` e `qrCodeDataUrl` do segredo novo

#### Scenario: Conta sem senha e sem 2FA
- **WHEN** um usuário sem `password` e com `twoFactorEnabled: false` chama a rota
- **THEN** a resposta traz o QR do segredo pendente sem pedir senha

### Requirement: Bloqueio por usuário no passo de código
`TwoFactorService.verifyCode` SHALL contar as falhas por `userId` no Redis e, com 5 falhas dentro de 15 minutos, SHALL recusar com 429 qualquer verificação, inclusive de código correto, até a janela expirar. Uma verificação aceita SHALL zerar o contador. Se o Redis falhar, a verificação SHALL ser recusada (nunca aceita).

#### Scenario: Quinta falha bloqueia
- **WHEN** o mesmo usuário erra o código 5 vezes seguidas, vindo de IPs diferentes
- **THEN** a sexta tentativa, mesmo com o código correto, responde 429 e não emite sessão

#### Scenario: Sucesso zera o contador
- **WHEN** o usuário erra 3 vezes e depois acerta
- **THEN** o login conclui e `auth:2fa:fail:<userId>` deixa de existir

#### Scenario: Redis indisponível
- **WHEN** o serviço de contagem lança erro durante `completeTwoFactorLogin`
- **THEN** a chamada rejeita e `session.create` não é chamado

### Requirement: O código TOTP só vale uma vez
`TwoFactorService.verifyCode` SHALL aceitar um código TOTP somente se o step dele for maior que `twoFactorLastStep`, e SHALL gravar o step aceito de forma atômica (`updateMany` condicional, aceitando apenas `count === 1`).

#### Scenario: Replay do mesmo código
- **WHEN** um código TOTP válido é aceito e o mesmo código é enviado de novo dentro da janela
- **THEN** a segunda verificação retorna `false`

#### Scenario: Duas requisições simultâneas
- **WHEN** duas verificações com o mesmo código TOTP válido rodam em paralelo
- **THEN** exatamente uma retorna `true`

### Requirement: O código de backup é consumido de forma atômica
`TwoFactorService.verifyCode` SHALL consumir um código de backup com `twoFactorBackupCode.updateMany` filtrando `codeHash`, `userId` e `usedAt: null`, e SHALL aceitá-lo somente quando `count === 1`.

#### Scenario: Duas requisições simultâneas com o mesmo código de backup
- **WHEN** duas verificações com o mesmo código de backup ainda não usado rodam em paralelo
- **THEN** exatamente uma retorna `true`

#### Scenario: Código de backup já usado
- **WHEN** o mesmo código de backup é enviado depois de consumido
- **THEN** a verificação retorna `false`

#### Scenario: Código de backup de outro usuário
- **WHEN** um código de backup válido de outro usuário é enviado
- **THEN** a verificação retorna `false` e o código do outro usuário continua não usado

### Requirement: O `pendingToken` é de uso único
O `pendingToken` SHALL carregar um `jti` aleatório (`randomUUID`) e `AuthService.completeTwoFactorLogin` SHALL aceitá-lo uma única vez, registrando o `jti` no Redis (`SET NX`, TTL de 5 minutos) depois que o código é aceito.

#### Scenario: Reuso depois de um login bem-sucedido
- **WHEN** um `pendingToken` já usado com sucesso é enviado de novo com um código válido
- **THEN** a chamada lança `UnauthorizedException('Sessão de verificação expirada, faça login novamente')` e nenhuma sessão é emitida

#### Scenario: Erro de digitação não queima o token
- **WHEN** um código errado é enviado e em seguida o código certo, com o mesmo `pendingToken`
- **THEN** a segunda chamada conclui o login

#### Scenario: Token sem `jti`
- **WHEN** `completeTwoFactorLogin` recebe um JWT assinado com `purpose: '2fa-pending'` mas sem `jti`
- **THEN** lança `UnauthorizedException('Token de verificação inválido')`
