# Design

## Decisão 1: reaproveitar `PlanAccessService` sem expor o estado da conta

A regra do repositório manda o estado da conta passar por `PlanAccessService`. O método existente, `assertUserActive`, lança `ForbiddenException('Usuário inativo')` (403), certo para automações, errado para login: 403 `Usuário inativo` diria a quem tenta entrar que a conta existe e foi desativada. Alternativas:

| Opção | Contras |
|---|---|
| Usar `assertUserActive` e capturar a exceção em cada fluxo | Faz uma consulta extra por chamada e cada fluxo reinventa o tratamento |
| Ler `user.isActive` direto em cada fluxo | Espalha a regra, contra a convenção |
| **Novo `isUserActive(userId): Promise<boolean>` em `PlanAccessService`, com `assertUserActive` delegando a ele (escolhida)** | Um método a mais; a regra "o que é conta ativa" continua num lugar só |

Onde o usuário já foi carregado na mesma função (`login`, `completeTwoFactorLogin`, `oauthLogin`), usa-se o `isActive` da linha já lida para não fazer uma segunda consulta. Onde não foi (`resetPassword`, que só tem o `userId` do token) chama-se `isUserActive`. Em `isSessionActive` e no `ApiKeyGuard` a checagem entra como condição da consulta que já existe.

## Decisão 2: checar na consulta da sessão, não no `JwtStrategy`

O `JwtStrategy.validate` roda em **toda** requisição autenticada. Uma consulta extra de usuário ali custaria uma ida ao banco por requisição. `isSessionActive` já busca a `Session`; basta somar `user: { isActive: true }` ao `where` (o Prisma faz o join na mesma consulta). Cobre também a corrida em que uma sessão nasce depois do `deleteMany` da desativação.

## Decisão 3: chaves de API não voltam sozinhas na reativação

Desativar revoga as chaves (`revokedAt = now`). Restaurar na reativação reabriria acesso de uma chave que pode ter sido a causa da desativação (vazada, abusada). Reativar a conta devolve o login, não as chaves; o usuário gera novas. É o comportamento mais seguro e o mais simples (nada a "des-revogar").

## Decisão 4: atomicidade

`UsersService.update` hoje faz `user.update`, `session.deleteMany` e os `auditLog.create` como chamadas soltas. Se a revogação falhar depois do `update`, a conta fica desativada com sessões vivas. Agrupar `user.update`, `session.deleteMany` e `apiKey.updateMany` numa `$transaction` quando `isActive === false`. O `auditLog` pode continuar fora (registro, não controle de acesso).

## Mensagens (sem enumeração)

| Fluxo | Resposta para conta inativa |
|---|---|
| `login` | 401 `Credenciais inválidas`, depois de verificar a senha |
| `completeTwoFactorLogin` | 401 `Credenciais inválidas` |
| `oauthLogin` | `UnauthorizedException('Credenciais inválidas')` (o callback redireciona como na recusa de vínculo de `fix-oauth-account-takeover`) |
| `resetPassword` | 400 `Token inválido ou expirado` |
| sessão | 401 `Sessão inválida ou expirada` (a do `JwtStrategy`) |
| `ApiKeyGuard` | 401 `Chave de API inválida` (a de chave revogada) |

Nenhuma migration, nenhum env novo.
