# Tasks

Grupos 0 a 3 e 5 são do agente `backend`; o grupo 4 é do agente `frontend`. Comandos de `yarn` rodam no Windows (ver `CLAUDE.md` da raiz). Specs `*.spec.ts` ficam ao lado do código.

## 0. Pré-condições

- [ ] 0.1 Confirmar a ordem do `proposal.md`: `fix-session-token-uniqueness` arquivada e esta change antes de `split-auth-service`. Verificar com `openspec list` (a primeira não aparece como ativa) e `openspec list --specs`
- [ ] 0.2 Linha de base verde antes de mexer. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth` (anotar o total de testes)

## 1. Schema e migration (backend; sem mudança de comportamento)

- [ ] 1.1 Adicionar `emailVerifiedAt DateTime?` ao `User` em `prisma/schema.prisma`. Gerar a migration só como arquivo: `yarn --cwd packages/backend prisma migrate dev --create-only --name add_user_email_verified_at`. Se o Prisma propuser **reset** por drift, abortar e investigar; nunca aceitar. Verificar com `git diff --stat packages/backend/prisma` (o `schema.prisma` e uma pasta nova em `migrations/` cujo SQL só tem `ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3)`)
- [ ] 1.2 Aplicar sem reset e regenerar o client. Verificar com `yarn --cwd packages/backend prisma migrate deploy` e `yarn --cwd packages/backend prisma:generate && yarn --cwd packages/backend type-check`

## 2. Testes que reproduzem as falhas (escrever antes do código; TODOS devem falhar agora)

- [ ] 2.1 Novo `auth/auth.service.oauth.spec.ts`: os cenários de vínculo (pré-sequestro bloqueado, provedor não verificado, vínculo permitido, conta já vinculada, conta nova verificada ou não). Mock do `PrismaService` como em `auth.service.spec.ts`. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.service.oauth` e confirmar que "pré-sequestro bloqueado" falha porque `oAuthAccount.create` foi chamado
- [ ] 2.2 No mesmo arquivo, os cenários de 2FA do `oauthLogin` (retorno `requires2FA`, sem `session.create`) e do `resetPassword` (grava `emailVerifiedAt`, `oAuthAccount.deleteMany` só quando estava nulo, tudo na mesma `$transaction`). Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.service.oauth` e confirmar a falha desses casos
- [ ] 2.3 Novo `auth/strategies/oauth-strategies.spec.ts`: `emailVerified` das três strategies (Google verdadeiro, falso, ausente; Microsoft e Meta sempre falso). Verificar com `yarn --cwd packages/backend test --testPathPattern=oauth-strategies` e confirmar a falha (`emailVerified` indefinido)
- [ ] 2.4 Novo `auth/strategies/oauth-state.store.spec.ts`: `store` grava cookie `httpOnly` e entrega o `state`; `verify` aceita o par certo e devolve o verifier no modo PKCE, recusa sem cookie, recusa `state` diferente, apaga o cookie. Verificar com `yarn --cwd packages/backend test --testPathPattern=oauth-state.store` (falha: o arquivo ainda não existe)
- [ ] 2.5 Em `auth/auth.controller.spec.ts` (ou novo `auth.controller.oauth.spec.ts`): callback com 2FA (302 para `?requires2fa=1`, cookie do `pendingToken`, sem `access_token`, token fora do `Location`), callback recusado (302 para `?error=oauth_unavailable`), `2fa/login` com o token só no cookie. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.controller` e confirmar a falha
- [ ] 2.6 Teste HTTP do início do fluxo, no padrão de `api-keys/public-api.http.spec.ts`: `GET /auth/google` e `GET /auth/meta` devolvem redirect com `state` (e `code_challenge` no Google) e `Set-Cookie`; callback sem cookie responde 401 sem tocar o Prisma. Verificar com `yarn --cwd packages/backend test --testPathPattern=oauth.http` e confirmar a falha

## 3. Correção (backend)

- [ ] 3.1 `OAuthProfile.emailVerified: boolean` e o preenchimento nas três strategies (Google pelo `email_verified`; Microsoft e Meta fixos em `false`, com comentário do porquê). Verificar com `yarn --cwd packages/backend test --testPathPattern=oauth-strategies` (passa)
- [ ] 3.2 `oauthLogin`: regra de vínculo, `emailVerifiedAt` na criação, recusa genérica; extrair `issueTwoFactorChallenge(userId)` de `login` e usá-lo também em `oauthLogin`; `resetPassword` grava `emailVerifiedAt` e apaga vínculos na mesma `$transaction`. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.service`
- [ ] 3.3 `strategies/oauth-state.store.ts` (cookie por provedor, `timingSafeStringEqual` de `shared/crypto/timing-safe-equal.ts`) ligado às três strategies via `store` (PKCE S256 no Google e na Microsoft, só `state` na Meta). Ler `node_modules/passport-oauth2/lib/strategy.js` (linhas 105-113, 218-222, 289-297) antes de escrever. Verificar com `yarn --cwd packages/backend test --testPathPattern=oauth`
- [ ] 3.4 `AuthController`: callback devolve o redirect de 2FA com o cookie, trata `UnauthorizedException` com o redirect `oauth_unavailable`, e `2fa/login` lê o `pendingToken` do cookie e o apaga no sucesso; `VerifyTwoFactorLoginDto.pendingToken` vira `@IsOptional()` (sem `pendingToken` nem cookie: 401 `Sessão de verificação expirada, faça login novamente`). Verificar com `yarn --cwd packages/backend test --testPathPattern=auth` (tudo verde, inclusive os casos do grupo 2)
- [ ] 3.5 Type-check, lint sem reescrever e suíte completa. Verificar com `yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check && yarn --cwd packages/backend test`

## 4. Frontend (agente `frontend`)

- [ ] 4.1 Teste primeiro em `login-form.test.tsx`: com `?requires2fa=1` o formulário abre direto no passo do código e envia `POST /auth/2fa/login` só com `code`; com `?error=oauth_unavailable` mostra uma mensagem genérica (sem dizer se a conta existe). Verificar com `yarn --cwd packages/frontend test login-form` (falha)
- [ ] 4.2 Implementar em `components/auth/login-form.tsx` e `auth-provider.tsx` (`verifyTwoFactorLogin` aceita `pendingToken` ausente), com texto nos arquivos de `messages/`. Verificar com `yarn --cwd packages/frontend test login-form && yarn --cwd packages/frontend type-check`

## 5. Verificação final

- [ ] 5.1 Fluxo real com o backend rodando (`yarn dev:backend`, Postgres e Redis em `127.0.0.1`) e credenciais de teste de provedor, sem registrar segredos: (a) conta por senha não verificada + login Google com o mesmo e-mail termina em `?error=oauth_unavailable`; (b) conta com 2FA + login Google termina em `?requires2fa=1`; (c) callback colado sem o cookie responde 401. Verificar com `curl -i` no início do fluxo e no callback, conferindo `Location` e `Set-Cookie`
- [ ] 5.2 Executar a skill `security-review` sobre o diff. Verificar com o relatório sem achado aberto em vínculo de conta, 2FA, `state`/PKCE e cookies; qualquer achado volta para a correção

## Workflow follow-up

- `qa` repete 5.1 no navegador com um usuário real de teste por provedor e confere que um usuário já vinculado continua entrando.
- Análise do `devops`: nenhuma variável nova; a migration roda com `prisma migrate deploy` no deploy; conferir que as URLs de callback registradas nos provedores não mudaram.
- Abrir a change futura `add-email-verification` (fecha a enumeração no cadastro e remove a necessidade de reset para usar login social). Arquivar esta change depois da revisão e antes de começar `split-auth-service`.
