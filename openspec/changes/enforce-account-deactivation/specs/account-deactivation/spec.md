# Spec Delta

## Purpose

Garante que uma conta desativada não consegue entrar, redefinir a senha, manter sessão nem usar chave de API, e que a desativação revoga sessões e chaves, sem revelar a quem tenta que a conta está desativada.

## ADDED Requirements

### Requirement: Conta desativada não abre sessão
`AuthService.login`, `AuthService.completeTwoFactorLogin` e `AuthService.oauthLogin` SHALL recusar usuário com `isActive: false` com `UnauthorizedException('Credenciais inválidas')`, sem emitir sessão, sem emitir `pendingToken` e sem gravar evento `LOGIN`. No login por senha a recusa SHALL vir depois da verificação da senha, e SHALL ser indistinguível (mensagem e status) de uma senha errada.

#### Scenario: Login por senha de conta desativada
- **WHEN** um usuário com `isActive: false` faz login com a senha correta
- **THEN** a resposta é 401 `Credenciais inválidas`, e `session.create` não é chamado

#### Scenario: Mesma resposta para senha errada e conta desativada
- **WHEN** o login falha por senha errada e, em outro caso, por conta desativada com senha correta
- **THEN** as duas respostas têm o mesmo status e a mesma mensagem

#### Scenario: Conta com 2FA desativada depois da senha
- **WHEN** a conta é desativada entre o login por senha e o envio do código, e `completeTwoFactorLogin` recebe o `pendingToken` com código válido
- **THEN** lança `UnauthorizedException('Credenciais inválidas')` e nenhuma sessão é emitida

#### Scenario: Login social de conta desativada
- **WHEN** `oauthLogin` resolve (por vínculo existente) um usuário com `isActive: false`
- **THEN** lança `UnauthorizedException('Credenciais inválidas')` e `session.create` não é chamado

#### Scenario: Conta ativa continua entrando
- **WHEN** um usuário com `isActive: true` faz login com a senha correta
- **THEN** a sessão é emitida como antes

### Requirement: Conta desativada não redefine a senha
`AuthService.resetPassword` SHALL recusar com `BadRequestException('Token inválido ou expirado')` quando o dono do token está com `isActive: false`, sem gravar senha e sem marcar o token como usado.

#### Scenario: Token emitido antes da desativação
- **WHEN** existe um token de reset válido de um usuário que foi desativado depois e `resetPassword` é chamado com ele
- **THEN** a resposta é 400 `Token inválido ou expirado` e `user.update` não é chamado

### Requirement: Sessão de conta desativada deixa de valer
`AuthService.isSessionActive` SHALL retornar `false` para uma sessão cujo usuário está com `isActive: false`, na mesma consulta que confere a sessão, sem consulta adicional por requisição. O `JwtStrategy` SHALL continuar respondendo `Sessão inválida ou expirada`.

#### Scenario: Sessão criada depois da desativação
- **WHEN** existe uma linha de `Session` não expirada para um usuário com `isActive: false`
- **THEN** `isSessionActive` retorna `false` e uma rota protegida responde 401 `Sessão inválida ou expirada`

#### Scenario: A consulta carrega a condição do usuário
- **WHEN** `isSessionActive` consulta o banco
- **THEN** o `where` de `session.findFirst` inclui `user: { isActive: true }` e `user.findUnique` não é chamado

### Requirement: Chave de API de conta desativada é recusada
`ApiKeyGuard` SHALL recusar com `UnauthorizedException('Chave de API inválida')`, a mesma resposta de chave revogada ou inexistente, quando o dono da chave está com `isActive: false`, lendo `isActive` na consulta que já faz.

#### Scenario: Chave válida de usuário desativado
- **WHEN** uma requisição traz `X-API-Key` de uma chave não revogada e não expirada cujo dono está com `isActive: false`
- **THEN** a resposta é 401 `Chave de API inválida` e `apiKey.update` (contador de uso) não é chamado

#### Scenario: Mesma resposta de chave revogada
- **WHEN** a chave é recusada por dono desativado e, em outro caso, por estar revogada
- **THEN** status e mensagem são iguais

### Requirement: Desativar revoga sessões e chaves de forma atômica
`UsersService.update`, quando `dto.isActive === false`, SHALL gravar `isActive`, apagar todas as sessões do usuário e revogar (`revokedAt`) todas as chaves de API ainda não revogadas dele numa única `$transaction`. Reativar SHALL NOT restaurar chaves revogadas.

#### Scenario: Desativação
- **WHEN** um admin desativa um usuário que tem 2 sessões e 3 chaves de API ativas
- **THEN** a `$transaction` contém `user.update`, `session.deleteMany` e `apiKey.updateMany` com `revokedAt: null` no filtro, e depois disso não há sessão nem chave ativa para o usuário

#### Scenario: Falha na revogação
- **WHEN** `apiKey.updateMany` falha dentro da transação
- **THEN** `isActive` continua `true` (a transação desfaz) e a chamada rejeita

#### Scenario: Reativação
- **WHEN** o admin reativa o usuário
- **THEN** o usuário volta a poder entrar e as chaves que estavam revogadas continuam revogadas

### Requirement: `PlanAccessService` expõe o estado da conta sem lançar
`PlanAccessService.isUserActive(userId)` SHALL retornar `true` somente para usuário existente com `isActive: true`, e `assertUserActive` SHALL continuar lançando `ForbiddenException('Usuário inativo')` nos mesmos casos de antes.

#### Scenario: Usuário inexistente ou inativo
- **WHEN** `isUserActive` recebe o id de um usuário inexistente ou inativo
- **THEN** retorna `false` sem lançar

#### Scenario: Comportamento preservado para as automações
- **WHEN** `assertUserActive` recebe o id de um usuário inativo
- **THEN** lança `ForbiddenException('Usuário inativo')`
