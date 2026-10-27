# Proposal

## Why

O login por Google, Microsoft e Meta tem três falhas de autenticação, todas conferidas no código:

1. **Tomada de conta por pré-sequestro (alta).** `AuthService.oauthLogin` (`auth/auth.service.ts:212-219`) procura um `User` pelo e-mail devolvido pelo provedor e, se existir, vincula o login OAuth a ele (`oAuthAccount.create`, linhas 235-241) sem checar se o provedor afirma que o e-mail é verificado e sem checar se o dono da conta local provou ter o e-mail. O registro por senha (`register`, linhas 159-192) também não verifica e-mail e o schema nem tem campo para isso (`User` em `prisma/schema.prisma` não tem `emailVerifiedAt`; `grep -rn emailVerified packages/backend/src packages/backend/prisma/schema.prisma` não devolve nada). Cenário: o atacante registra `vitima@x.com` com uma senha dele; a vítima depois entra com Google, Meta ou Microsoft e cai na conta do atacante, que continua com a senha e vê tudo o que a vítima cadastrar. As três strategies só repassam `profile.emails[0].value` e descartam qualquer indicação de verificação (`google.strategy.ts:29`, `facebook.strategy.ts:29`, `microsoft.strategy.ts:35`).
2. **O login OAuth ignora o 2FA (alta).** `login` por senha devolve `requires2FA` + `pendingToken` quando `twoFactorEnabled` (linhas 78-86), mas `oauthLogin` (linhas 194-260) vai direto para `issueSession` (linha 255) sem olhar `twoFactorEnabled`. Quem conhece o e-mail da conta e controla um login social com o mesmo e-mail entra sem o segundo fator.
3. **OAuth sem `state` e sem PKCE (baixa).** Nenhuma das três strategies liga `state` nem `pkce` (`google.strategy.ts:10-17`, `facebook.strategy.ts:10-17`, `microsoft.strategy.ts:16-23`), e o controller (`auth.controller.ts:192-225`) só repassa o callback. É login CSRF: o atacante inicia o fluxo com a conta dele e faz o navegador da vítima abrir o callback, deixando a vítima logada na conta do atacante. Hoje `state: true` do `passport-oauth2` 1.8.0 nem funcionaria: o store padrão exige `express-session`, que o projeto não usa.

Quem sente: todo usuário que entra por login social, e qualquer vítima de pré-sequestro.

Correções de fato em relação ao pedido original (referências de linha): `facebook.strategy.ts` mapeia o e-mail na linha 29, não 62; `microsoft.strategy.ts` na linha 35, não 102.

## What Changes

- Novo campo `User.emailVerifiedAt` (nullable). É preenchido quando um provedor que afirma e-mail verificado cria a conta, e quando o dono prova a posse do e-mail redefinindo a senha pelo link enviado a ele. Nenhum usuário existente é marcado como verificado (sem backfill).
- As strategies passam a informar `emailVerified` no `OAuthProfile`. Google usa o `email_verified` do perfil; Microsoft e Meta **não afirmam** verificação nos perfis que o código recebe, então ficam sempre `false`.
- `oauthLogin` só vincula um login OAuth novo a um usuário existente pelo e-mail quando o provedor afirma e-mail verificado **e** `User.emailVerifiedAt` não é nulo. Fora disso recusa com 401 `Credenciais inválidas`, sem criar vínculo nem sessão. Conta já vinculada (provedor + id do provedor) continua entrando como hoje.
- Usuário novo criado por OAuth recebe `emailVerifiedAt` só se o provedor afirmou verificação.
- `resetPassword` passa a gravar `emailVerifiedAt` (o link foi para o e-mail da conta) e, quando era a primeira prova de posse, remove os vínculos OAuth anteriores e as sessões, para que quem pré-criou a conta por um provedor não mantenha acesso.
- `oauthLogin` aplica o mesmo passo de 2FA do login por senha. Como o callback é um redirect de navegador, o `pendingToken` vai em cookie `httpOnly` de 5 minutos (nunca na URL) e o redirect leva a `${FRONTEND_URL}/login?requires2fa=1`. `POST /auth/2fa/login` passa a aceitar o `pendingToken` do cookie quando o corpo não o traz.
- `state` e PKCE (S256) nas strategies do Google e da Microsoft; só `state` na Meta (limitação abaixo). Os valores ficam em cookie `httpOnly` do navegador que iniciou o fluxo, comparados no callback; callback sem cookie ou com `state` diferente responde 401 sem efeito.
- Callback cuja recusa vem do serviço (vínculo não permitido) redireciona para `${FRONTEND_URL}/login?error=oauth_unavailable` em vez de mostrar JSON cru.
- Ajuste mínimo no frontend (grupo 4 das tarefas): o `login-form` entende `?requires2fa=1` e `?error=oauth_unavailable`.
- Fora de escopo: fluxo de verificação de e-mail no cadastro por senha (change futura `add-email-verification`, que também fecharia a enumeração no registro), tela para vincular um provedor estando logado, normalizar caixa do e-mail (hoje `Ana@x.com` e `ana@x.com` são usuários diferentes), exigir PKCE na Meta (não verificado na documentação oficial: se a Meta aceitar `code_challenge`, vale uma change própria), e qualquer mudança em `Session`.

Limitação a sinalizar (regra do repositório: não contornar API): Microsoft Graph e Meta Graph, como as strategies os consomem, não trazem um indicador confiável de e-mail verificado. Por isso login Microsoft/Meta **nunca** vincula por e-mail a conta existente; só cria conta nova ou entra em vínculo já existente.

## Capabilities

### New Capabilities
- `oauth-account-linking`: quando um login social pode se ligar a uma conta existente, obrigação de 2FA no login social e proteção `state`/PKCE do fluxo.

### Modified Capabilities
(nenhuma; `auth-account-flows` e `session-issuance` estão em changes ainda não arquivadas e não são tocadas)

## Impact

- **Backend**: `packages/backend/src/modules/auth/` (`auth.service.ts`, `auth.controller.ts`, `strategies/*.ts`, `strategies/oauth-profile.interface.ts`, novo `strategies/oauth-state.store.ts`, `dto/two-factor.dto.ts`, specs correspondentes) e `prisma/schema.prisma`.
- **Migration**: uma, aditiva (`User.emailVerifiedAt DateTime?`). Detalhes e comandos seguros em `design.md`. Nunca `migrate reset`.
- **Env**: nenhuma variável nova (usa `NODE_ENV` e `FRONTEND_URL` já declaradas).
- **Frontend**: `packages/frontend/src/components/auth/login-form.tsx` (e teste) para os dois parâmetros de query.
- **Efeito visível para usuários**: quem tem conta por senha e ainda não vinculou nenhum provedor deixa de poder entrar por "Entrar com Google" até redefinir a senha uma vez (ver `design.md`).

## Ordem recomendada entre as changes de `auth/`

1. Arquivar `fix-session-token-uniqueness` (já completa; `split-auth-service` também exige isso).
2. **`fix-oauth-account-takeover` (esta)**, a de maior risco.
3. `harden-two-factor`.
4. `enforce-account-deactivation`.
5. `harden-auth-input-policy`.
6. `split-auth-service`, **depois** das quatro correções de segurança. Ela é refactor sem mudança de comportamento e seus testes de caracterização (hoje descrevem os quatro caminhos de `oauthLogin` e o `disableTwoFactor` atuais) devem ser escritos contra o comportamento já corrigido; se rodasse antes, travaria em teste o comportamento vulnerável e as correções teriam de reescrevê-lo. `remove-dead-auth-example` é independente (só apaga `auth/examples/`).
