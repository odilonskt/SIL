## 1. Backend: testes primeiro (backend)

- [ ] 1.1 Escrever specs em `auth.service.spec.ts` e `auth.controller.spec.ts`: senha certa sem TOTP gera `method: 'email'`, sem sessão e 1 e-mail; TOTP não envia e-mail; código errado 401; 5 erros invalidam; expirado; reuso; `pendingToken` de A com código de B. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=auth"` (deve falhar antes do código)
- [ ] 1.2 Escrever specs de reenvio (cooldown 60 s, máximo 3, resposta idêntica sem pendência), falha do `MailService` (503, sem sessão, sem e-mail/código em log) e flag desligada. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=auth"`
- [ ] 1.3 Escrever specs do OAuth: sem cookie de sessão antes do código, `login_pending` httpOnly, `Location` sem token, cadastro novo também passa pelo código. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=auth"`

## 2. Backend: implementação (backend)

- [ ] 2.1 Declarar `AUTH_EMAIL_OTP_ENABLED` (padrão `true`) em `src/config/env.schema.ts` e atualizar os `.env*.example` com o `devops`. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=env"`
- [ ] 2.2 Estender `shared/redis/redis.service.ts` (gravar com TTL, incrementar, apagar), reaproveitando o de `harden-two-factor` se já existir. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=redis"`
- [ ] 2.3 Adicionar `MailService.sendLoginCodeEmail` (pt primeiro, sem código em log). Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=mail"`
- [ ] 2.4 Implementar no `login`/`completeTwoFactorLogin` o ramo `method: 'email'` (hash, timing-safe, uso único, 5 tentativas, TTL 10 min, falha fecha) e `POST /auth/2fa/email/resend` com throttle estrito e `LOGIN_OTP_SENT`/`LOGIN_OTP_FAILED`. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=auth"`
- [ ] 2.5 Implementar o OAuth: `oauthLogin` sem sessão, cookie `login_pending`, redirect `/login/verificar`, `2fa/login` aceita token do cookie. Confirmar o contrato com `fix-oauth-account-takeover`. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=auth"`
- [ ] 2.6 Rodar tipos e lint. Verificar com `powershell -Command "yarn --cwd packages/backend type-check; yarn --cwd packages/backend lint:check"`

## 3. Frontend (frontend)

- [ ] 3.1 Escrever testes do passo de código: campo `autocomplete="one-time-code"`, `inputMode="numeric"`, e-mail mascarado, reenvio com contagem, erro anunciado, rota `/login/verificar`. Verificar com `powershell -Command "yarn --cwd packages/frontend test login"` (deve falhar antes)
- [ ] 3.2 Implementar o passo de código no login, a rota `/login/verificar` e as chamadas em `lib/api.ts`, só com tokens de cor. Verificar com `powershell -Command "yarn --cwd packages/frontend test login"`
- [ ] 3.3 Adicionar textos nos 7 idiomas (`ar`, `en`, `es`, `ja`, `ko`, `pt`, `zh`) em `messages/`. Verificar com `powershell -Command "yarn --cwd packages/frontend test messages"`
- [ ] 3.4 Tipos e lint do frontend. Verificar com `powershell -Command "yarn --cwd packages/frontend type-check"`

## 4. QA, revisão e segurança (qa, reviewer, security)

- [ ] 4.1 QA em runtime com SMTP de captura (Mailpit no Docker ou #163): login por senha, TOTP, os três provedores OAuth, reenvio, falha de SMTP. Verificar com `powershell -Command "yarn test"` e roteiro manual registrado na issue
- [ ] 4.2 `reviewer` revisa o diff (obrigatório, é auth). Verificar com `powershell -Command "git diff --stat main"`
- [ ] 4.3 `security` revisa: código nunca em log/resposta, ownership, fail-closed, cookie, throttle, enumeração. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPattern=auth"`

## 5. Entrega (devops)

- [ ] 5.1 Antes de ligar em produção: confirmar #163 e #164; comentar na #312 o escopo reduzido; documentar a flag de rollback. Verificar com `powershell -Command "gh issue view 312 --json state"`
