# Spec Delta

## Purpose

Define o que a administração de contas (`/users`) permite, a quem, e que efeitos de segurança acompanham cada mudança.

## ADDED Requirements

### Requirement: Acesso por papel, decidido no servidor
A listagem de usuários SHALL ser permitida a `ADMIN` e `SUPPORT`, e a alteração de uma conta SHALL ser permitida somente a `ADMIN`. O papel exigido SHALL ser lido do banco pelo `RolesGuard`, não da claim do token nem de dado enviado pelo cliente.

#### Scenario: Metadados de papel nas rotas
- **WHEN** se inspeciona o controller de usuários
- **THEN** `GET /users` exige `ADMIN` ou `SUPPORT`, `PATCH /users/:id` exige apenas `ADMIN`, e o controller usa `RolesGuard`

#### Scenario: Usuário comum tenta listar
- **WHEN** um usuário com papel `USER` chama `GET /users`
- **THEN** o `RolesGuard` responde 403 e nenhum dado é lido

### Requirement: Listagem nunca expõe segredos
A listagem e o resultado de uma atualização SHALL conter apenas `id`, `name`, `email`, `role`, `isActive` e `createdAt`, e SHALL NOT conter hash de senha, segredo de 2FA ou qualquer outro campo do usuário.

#### Scenario: Campos devolvidos
- **WHEN** `findAll` é executado
- **THEN** a consulta usa um `select` restrito aos seis campos e o resultado não contém `password` nem `twoFactorSecret`

#### Scenario: Paginação e busca
- **WHEN** `findAll` recebe `page`, `limit` e `search`
- **THEN** aplica `skip`/`take` correspondentes, busca por nome ou e-mail sem diferenciar maiúsculas e devolve `meta` com `total`, `page`, `limit` e `totalPages`

#### Scenario: Limite máximo na entrada
- **WHEN** a query chega com `limit` acima de 50, abaixo de 1 ou não numérico
- **THEN** a validação do DTO rejeita a requisição com 400

### Requirement: O admin não altera a própria conta por esta rota
`PATCH /users/:id` SHALL recusar com 403 qualquer tentativa de o administrador autenticado alterar a si próprio, para que ele não se rebaixe ou se desative e fique sem acesso ao painel.

#### Scenario: Auto-alteração
- **WHEN** o admin com id `A` chama `update` com `targetUserId = A`
- **THEN** lança `ForbiddenException` e nada é lido nem escrito no banco

### Requirement: Só papel e ativação são alteráveis, e o alvo precisa existir
`update` SHALL aceitar somente `role` e `isActive`; qualquer outro campo SHALL ser rejeitado na validação do DTO, e um alvo inexistente SHALL resultar em 404.

#### Scenario: Campo fora da lista
- **WHEN** o corpo traz um campo além de `role` e `isActive` (por exemplo `email` ou `password`)
- **THEN** a validação rejeita com 400 e nada é gravado

#### Scenario: Papel inválido
- **WHEN** o corpo traz um `role` que não existe no enum
- **THEN** a validação rejeita com 400

#### Scenario: Usuário inexistente
- **WHEN** o alvo não existe
- **THEN** lança `NotFoundException` e nenhuma escrita acontece

### Requirement: Mudança de papel ou desativação revoga as sessões e é auditada
Quando `role` é alterado ou `isActive` passa a `false`, o sistema SHALL apagar todas as sessões do usuário alvo. Toda alteração de `role` SHALL gravar auditoria `USER_ROLE_CHANGED` e toda alteração de `isActive` SHALL gravar `USER_ACTIVATED` ou `USER_DEACTIVATED`, com o admin como autor e o alvo como entidade.

#### Scenario: Rebaixamento revoga sessões
- **WHEN** o admin altera o `role` de outro usuário
- **THEN** `session.deleteMany` é chamado com o `userId` do alvo e uma auditoria `USER_ROLE_CHANGED` é gravada

#### Scenario: Desativação
- **WHEN** o admin envia `isActive: false` para outro usuário
- **THEN** as sessões do alvo são apagadas e a auditoria `USER_DEACTIVATED` é gravada

#### Scenario: Reativação não revoga sessões
- **WHEN** o admin envia `isActive: true`
- **THEN** a auditoria `USER_ACTIVATED` é gravada e nenhuma sessão é apagada
