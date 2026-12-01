# Tasks

Em toda tarefa: teste primeiro (precisa falhar), depois o código. Jest sempre com `--maxWorkers=2`, um passo pesado por vez.

## 0. Pré-requisitos

- [ ] 0.1 Respostas do dono às perguntas em aberto de `design.md`. Verificar: decisões anotadas no `design.md`
- [x] 0.2 Base atualizada: rebasear em `develop` depois do merge do #422. Verificar com `git log --oneline -1 origin/develop`

## 1. Normalização (pode virar um PR sozinho)

- [x] 1.1 Testes: `auth/utils/normalize-email.spec.ts`; casos de caixa e espaços nos DTOs (`register.dto.spec.ts` e novo `login.dto.spec.ts`); `oauthLogin` com e-mail em maiúsculas (`auth.service.oauth.spec.ts`); `/vincular` com e-mail em maiúsculas (`telegram-bot.service.spec.ts`). Verificar com `yarn --cwd packages/backend test --maxWorkers=2 --testPathPattern="normalize-email|dto|oauth|telegram-bot.service"` e confirmar a falha
- [x] 1.2 `normalizeEmail` e `@Transform` nos 3 DTOs; uso em `oauthLogin` e no `/vincular`. Verificar com o mesmo comando, agora verde
- [x] 1.3 Migration `normalize_user_email` (só dados, com aborto por colisão), revisada pelo agente `migrations`. Verificar com `prisma migrate deploy` no Postgres local: um caso sem colisão e outro com colisão (aborta, nenhuma linha muda)

## 2. Verificação no backend

- [x] 2.1 Testes em `auth.service.spec.ts` e `auth.controller.spec.ts` para os requisitos "Cadastro com resposta única", "Verificação por link" e "Sem sessão para e-mail não verificado"; ajustar o caso atual de `register` (hoje espera `ConflictException` e sessão). Verificar com `yarn --cwd packages/backend test --maxWorkers=2 --testPathPattern=auth` e confirmar a falha
- [x] 2.2 `MailService.sendEmailVerificationEmail(to, url)` e `sendAccountExistsEmail(to, forgotUrl)` com `layout()`, e teste em `mail.service.spec.ts`. Verificar com `--testPathPattern=mail.service`
- [x] 2.3 `AuthService`: `register` (202, sem sessão, `P2002`, envio sem `await`), `verifyEmail`, barreira em `login`/`completeTwoFactorLogin`/`oauthLogin` com reenvio via `RedisService.claimOnce`; `assignFreePlan` passa para a verificação. `AuthController`: `register` responde 202 sem cookie; novo `POST /auth/verify-email` com `@Public()` e o throttle padrão; callback OAuth trata `requiresEmailVerification` com redirecionamento para `/login?verify=1`. Verificar com `--testPathPattern=auth`
- [x] 2.4 Type-check, lint e suíte do backend. Verificar com `yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check && yarn --cwd packages/backend test --maxWorkers=2`

## 3. Frontend

- [x] 3.1 Testes: `register-form.test.tsx` (sucesso vai para `/login?registered=1`), `login-form` (mostra o aviso em `registered=1`, `verify=1` e em `requiresEmailVerification`), `app/verify-email/page.test.tsx` (sucesso, link inválido). Verificar com `yarn --cwd packages/frontend test --maxWorkers=2 register-form login-form verify-email` e confirmar a falha
- [x] 3.2 `auth-provider.tsx` (`register` não grava usuário; `login` devolve `requiresEmailVerification`), `login-form.tsx`, `register-form.tsx`, `app/verify-email/page.tsx` (POST ao abrir, depois link para o login), textos nos 7 `messages/*.json`. Verificar com `yarn --cwd packages/frontend test --maxWorkers=2 && yarn --cwd packages/frontend type-check`

## 4. Fechamento

- [x] 4.1 Atualizar `openspec/changes/harden-auth-input-policy/proposal.md` e `tasks.md` (o item de registro passa para cá) e marcar `GO_LIVE.md` §4: e-mail real de teste vira bloqueador. Verificar lendo o diff
- [ ] 4.2 Fumaça local (backend em `127.0.0.1`, e-mail capturado em dev): cadastro novo e repetido com resposta igual e sem `Set-Cookie`; login antes da verificação devolve `requiresEmailVerification`; clicar no link; login depois entra. Verificar com `curl -i`, registrando só status e corpo
- [ ] 4.3 Skill `security-review` sobre o diff, sem achado aberto em enumeração, sessão e token
