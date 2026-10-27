# Proposal

## Why

Desativar uma conta (`PATCH` de usuário com `isActive: false`, `users/users.service.ts:46-96`) só apaga as sessões existentes (linhas 67-72). Nada impede que a conta volte a funcionar logo em seguida, todos os pontos conferidos no código:

- **Login por senha**: `AuthService.login` (`auth.service.ts:53-89`) carrega o usuário, confere a senha e abre a sessão; `isActive` nunca é lido.
- **Segundo fator**: `completeTwoFactorLogin` (`auth.service.ts:91-119`) e `finishLogin` (linhas 121-143) também não olham `isActive`.
- **Login social**: `oauthLogin` (`auth.service.ts:194-260`) idem; um vínculo OAuth existente reabre a conta desativada.
- **Redefinição de senha**: `resetPassword` (`auth.service.ts:404-434`) aceita o token e troca a senha de uma conta inativa. `forgotPassword` já pula contas inativas (linha 374), mas um token emitido antes da desativação continua válido por até 30 minutos.
- **Sessões emitidas depois**: `JwtStrategy.validate` (`strategies/jwt.strategy.ts:31-44`) só confere a existência da `Session`. Uma sessão aberta nos instantes entre ler o usuário e a desativação (a corrida é real: o `deleteMany` roda uma vez só) continua válida até 7 dias.
- **Chave de API**: `ApiKeyGuard` (`api-keys/guards/api-key.guard.ts:42-78`) valida só revogação, expiração e plano. Um usuário desativado segue usando a API pública com a chave dele; desativar não revoga as chaves.

Quem sente: o admin que desativa um usuário abusivo (ou uma conta comprometida) e vê o acesso continuar, e o suporte que não tem como cortar a API de uma conta.

Correções de fato em relação ao pedido original: `jwt.strategy.ts:149-162` não existe (o arquivo tem 46 linhas; a validação está nas linhas 31-44); `api-key.guard.ts:129-165` idem (o arquivo tem 108 linhas; as checagens estão em 42-78); `users.service.ts:101-106` idem (97 linhas; a revogação está em 67-72). `shared/plan-access/plan-access.service.ts` já tem `assertUserActive` (linhas 57-66), mas ele lança `ForbiddenException('Usuário inativo')`, uma mensagem que entregaria o estado da conta numa tela de login; por isso a change adiciona um irmão booleano em vez de reaproveitar o `assert` direto (ver `design.md`).

## What Changes

- `PlanAccessService` ganha `isUserActive(userId): Promise<boolean>`; `assertUserActive` passa a delegar a ele, sem mudar comportamento nem mensagem para os chamadores atuais (campanhas e sales posts).
- `login`, `completeTwoFactorLogin`, `oauthLogin` e `resetPassword` recusam conta com `isActive: false`, **com a mesma resposta genérica de cada fluxo** (a de credenciais inválidas), sem emitir sessão nem `pendingToken`. No login por senha a recusa vem **depois** de verificar a senha, para o tempo e a mensagem não distinguirem conta inativa de senha errada.
- `AuthService.isSessionActive` (usado pelo `JwtStrategy`) passa a exigir `user.isActive` na própria consulta da sessão, sem consulta extra por requisição. O `JwtStrategy` continua respondendo `Sessão inválida ou expirada`.
- `ApiKeyGuard` passa a ler `user.isActive` na consulta que já faz e recusa com a mesma resposta de chave revogada (`Chave de API inválida`).
- Desativar um usuário revoga, numa única `$transaction`, o `isActive`, as sessões e todas as chaves de API ainda não revogadas (`revokedAt`). Reativar **não** restaura as chaves: o usuário cria novas.
- Fora de escopo: bots de Telegram e Discord (já passam por `assertUserActive` nas automações), apagar dados do usuário, notificar o usuário da desativação, e a UI do admin.

## Capabilities

### New Capabilities
- `account-deactivation`: o que uma conta desativada não pode fazer (entrar, redefinir senha, manter sessão, usar chave de API) e o que a desativação revoga.

### Modified Capabilities
(nenhuma)

## Impact

- **Backend**: `auth/auth.service.ts`, `auth/strategies/jwt.strategy.ts` (só se necessário; a lógica fica em `isSessionActive`), `api-keys/guards/api-key.guard.ts`, `users/users.service.ts`, `shared/plan-access/plan-access.service.ts` e os specs correspondentes.
- **Banco / migrations / env**: nenhum.
- **Frontend**: nenhum.

## Ordem recomendada entre as changes de `auth/`

1. Arquivar `fix-session-token-uniqueness`.
2. `fix-oauth-account-takeover`.
3. `harden-two-factor`.
4. **`enforce-account-deactivation` (esta)**: toca os mesmos métodos (`login`, `completeTwoFactorLogin`, `oauthLogin`, `resetPassword`); aplicar depois das duas anteriores evita conflito.
5. `harden-auth-input-policy`.
6. `split-auth-service`, só depois das quatro correções (o refactor preserva comportamento; os testes de caracterização devem fixar o comportamento já corrigido).
