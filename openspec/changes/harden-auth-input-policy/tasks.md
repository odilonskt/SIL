# Tasks

Grupos 0 a 2 e 4 são do agente `backend`; o grupo 3 é do agente `frontend`. Comandos de `yarn` rodam no Windows (ver `CLAUDE.md` da raiz). Testes ficam ao lado do código. Nenhuma senha, e-mail ou hash real entra em teste, log ou relatório: usar valores gerados no próprio teste.

## 0. Pré-condições

- [ ] 0.1 Confirmar que `harden-two-factor` já foi aplicada (existe `shared/redis/attempt-limiter.service.ts`) e a ordem do `proposal.md`. Verificar com `ls packages/backend/src/modules/shared/redis` e `openspec list`
- [ ] 0.2 Linha de base verde. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth` (anotar o total)

> **Nota (#76):** o item de registro com resposta única (1.2, 1.5, 2.3, 3.1 parte do cadastro, 3.2 `register`) passou para a change `add-email-verification`, que já o entrega (202, sem sessão, mesma resposta). O resto continua aqui.

## 1. Testes que reproduzem as falhas (escrever antes do código; TODOS devem falhar agora)

- [ ] 1.1 Novo `auth/dto/password-policy.spec.ts` com `validate` do `class-validator` nos DTOs: 9, 10, 128 e 129 caracteres para `RegisterDto`, `ResetPasswordDto`, `ChangePasswordDto.newPassword`; `LoginDto` aceita 6 e recusa 129; `currentPassword` e `DisableTwoFactorDto.password` recusam 129; e-mail com 255 caracteres recusado nos três DTOs. Verificar com `yarn --cwd packages/backend test --testPathPattern=password-policy` e confirmar a falha (hoje 6 passa e 129 passa)
- [ ] 1.2 Em `auth/auth.service.spec.ts`, `register`: resposta única para e-mail novo e existente, sem `session.create`, `hashPassword` e envio de e-mail uma vez cada nos dois caminhos, envio pendente não trava, `P2002` tratado, limite de 3 por hora (4º pedido sem criar nem enviar). Ajustar o caso atual de `register` com conflito (hoje espera `ConflictException`). Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.service -t register` e confirmar a falha
- [ ] 1.3 No mesmo arquivo, `login`: `verifyPassword` chamado com hash `$argon2` para e-mail inexistente e para conta sem senha; 10 falhas por e-mail (inclusive inexistente) levam a 429 antes de verificar a senha; sucesso zera; variação de caixa compartilha contador; chave `auth:login:fail:` + 64 hex; Redis lançando erro rejeita. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.service -t login` e confirmar a falha
- [ ] 1.4 No mesmo arquivo, `forgotPassword`: resolve com o envio pendente, respostas idênticas para existente, inexistente e inativo, falha em segundo plano vai para o log, limite de 3 por hora. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.service -t forgotPassword` e confirmar a falha (hoje aguarda o envio)
- [ ] 1.5 Em `auth/auth.controller.spec.ts`: `POST /auth/register` responde 202, mesmo corpo nos dois casos, sem `Set-Cookie`. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.controller` e confirmar a falha (hoje 201 com cookie)

## 2. Correção (backend)

- [ ] 2.1 DTOs: `@MinLength(10) @MaxLength(128)` nas três senhas novas, `@MaxLength(128)` em `LoginDto.password`, `currentPassword` e `DisableTwoFactorDto.password`, `@MaxLength(254)` nos e-mails dos DTOs de login, registro e esqueci-a-senha. Verificar com `yarn --cwd packages/backend test --testPathPattern=password-policy`
- [ ] 2.2 `auth/utils/password.util.ts`: hash fictício preguiçoso (`getDummyHash()`), sem log. `login` usa-o nos caminhos sem usuário ou sem senha e aplica o limite por e-mail com `AttemptLimiterService`; helper único de chave (`SHA-256` do e-mail em minúsculas, sem espaços) reaproveitado nos três fluxos. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.service -t login`
- [ ] 2.3 `MailService.sendRegistrationReceivedEmail(to, loginUrl)` (modelo único para os dois casos; `loginUrl` a partir de `FRONTEND_URL`) e `AuthService.register` com resposta única, sem sessão, tratamento de `P2002` e limite por e-mail; `AuthController.register` responde `202` com a mensagem genérica e sem cookie. Verificar com `yarn --cwd packages/backend test --testPathPattern="auth.service|auth.controller|mail"`
- [ ] 2.4 `forgotPassword` com trabalho em segundo plano (método privado chamado sem `await`, com `.catch` que registra no log) e limite por e-mail. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.service -t forgotPassword`
- [ ] 2.5 Type-check, lint sem reescrever e suíte completa. Verificar com `yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check && yarn --cwd packages/backend test`

## 3. Frontend (agente `frontend`)

- [ ] 3.1 Testes primeiro: `register-form.test.tsx` (sucesso leva a `/login` com aviso "se o cadastro for possível, enviamos um e-mail"; senha com 9 ou 129 caracteres recusada), e testes dos formulários de redefinição e de troca de senha (10 a 128). Verificar com `yarn --cwd packages/frontend test register-form reset-password-form change-password-form` e confirmar a falha
- [ ] 3.2 Implementar: `auth-provider.tsx` (`register` deixa de gravar o usuário e de ir para `/dashboard`; vai para `/login?registered=1`), `login-form.tsx` mostra o aviso, `register-form.tsx`, `reset-password-form.tsx` e `change-password-form.tsx` com `.min(10)` e `.max(128)`, textos em todos os arquivos de `messages/`. Verificar com `yarn --cwd packages/frontend test && yarn --cwd packages/frontend type-check`

## 4. Verificação final

- [ ] 4.1 Contra o backend rodando (`yarn dev:backend`, Postgres e Redis em `127.0.0.1`), com e-mails de teste: `POST /auth/register` com e-mail novo e com e-mail existente devolve o mesmo status e corpo e nenhum `Set-Cookie`; `POST /auth/forgot-password` idem para existente e inexistente; onze logins errados do mesmo e-mail, de IPs simulados por `X-Forwarded-For` só se o `trust proxy` estiver ligado, terminam em 429; comparar as medianas de tempo de 30 chamadas de login com e-mail inexistente e existente com senha errada (a diferença não deve passar de poucos milissegundos). Verificar com `curl -i -w '%{time_total}'`, registrando só status, corpo e tempos
- [ ] 4.2 Executar a skill `security-review` sobre o diff. Verificar com o relatório sem achado aberto em enumeração, tempo, limites e política de senha; qualquer achado volta para a correção

## Workflow follow-up

- `qa` repete 4.1 no navegador (cadastrar, receber o aviso, entrar; esqueci a senha; troca de senha com 9 e 129 caracteres) e confere que um usuário antigo com senha de 6 caracteres ainda entra.
- Análise do `devops`: nenhuma variável nova nem migration; conferir que o e-mail "pedido de cadastro" sai pelo mesmo SMTP dos demais e que `docs/TESTING.md` reflete o novo cadastro.
- Incluir na nota de release: cadastro não abre mais a sessão; senhas novas têm de 10 a 128 caracteres. Abrir a change futura `add-email-verification`. Arquivar esta change depois da revisão e antes de `split-auth-service`.
