## Why

Hoje a senha (ou o login social) sozinha abre a sessão para quem não ativou TOTP. Conferido no código (`packages/backend/src/modules/auth/`):

- `AuthService.login` confere a senha e, sem `twoFactorEnabled`, chama `finishLogin` direto (`auth.service.ts`, bloco após `isLegacyHash`); só com TOTP devolve `{ requires2FA, pendingToken }` (JWT `purpose: '2fa-pending'`).
- `AuthService.oauthLogin` (Google, Microsoft, Meta) emite a sessão direto, e `handleOAuthCallback` (`auth.controller.ts`) grava o cookie e redireciona para `/dashboard`. Isso vale também para conta nova criada por OAuth.
- `finishLogin` já envia `sendNewDeviceLoginEmail` em dispositivo novo (aviso depois do fato, não bloqueia nada).

Quem tem a senha vazada, ou a conta de e-mail-provedor social do alvo, entra sem barreira. O pedido: todo login passa a exigir um código de 6 dígitos enviado ao e-mail da conta; quem já tem TOTP usa só o TOTP (um segundo fator por login). Vale para senha e para Google/Microsoft/Meta.

Quem sente: todos os usuários sem TOTP (passam a digitar um código a cada login) e o time (passa a depender de e-mail funcionando).

## What Changes

- Senha correta e sem TOTP: o login não emite sessão. Gera código de 6 dígitos (`crypto.randomInt`), guarda só o **hash** no Redis (TTL 10 min, contador de 5 tentativas, uso único), envia por `MailService.sendLoginCodeEmail` e responde `{ requires2FA: true, method: 'email', pendingToken }`. Com TOTP, o fluxo atual continua (`method: 'totp'`), sem e-mail de código.
- `completeTwoFactorLogin` ramifica por `method` do `pendingToken`; compara com `shared/crypto/timing-safe-equal.ts`; apaga o código ao acertar; 5 erros o invalidam.
- Nova rota `POST /auth/2fa/email/resend`: cooldown de 60 s e no máximo 3 reenvios por login; resposta idêntica exista ou não pendência válida.
- OAuth (inclusive cadastro novo): `oauthLogin` deixa de emitir sessão e gera o mesmo `pendingToken` + código. O callback grava o token em cookie `httpOnly` curto (`login_pending`, `SameSite=Lax`, path `/auth`) e redireciona para `${FRONTEND_URL}/login/verificar`; o token nunca vai na URL. `POST /auth/2fa/login` aceita o token do corpo ou do cookie.
- Falha de envio fecha: o login não conclui (503 genérico), sem bypass; nenhum e-mail, código ou dado pessoal em log.
- Env `AUTH_EMAIL_OTP_ENABLED` (Zod, padrão `true`): chave de rollback de emergência, não um modo normal.
- Throttle mais estrito na verificação e no reenvio; `logAuthEvent` com `LOGIN_OTP_SENT` e `LOGIN_OTP_FAILED`.
- Frontend: passo de código acessível no login (6 dígitos, `autocomplete="one-time-code"`, `inputMode="numeric"`, reenvio com contagem regressiva, e-mail mascarado), rota `/login/verificar` para OAuth, textos nos 7 idiomas, só tokens de cor.
- Fora de escopo: verificação de e-mail no cadastro (#76, o código no login não a substitui), fila/retry/templates de e-mail (#164, #165), SPF/DKIM/DMARC (#163), lista de sessões e botão "não fui eu" (#312), "lembrar este dispositivo", código por SMS, trocar o TOTP, e qualquer mudança em `Session`.

Dependências e riscos (detalhe em `design.md`): depende de SMTP funcionando em produção (#163, #164); se o e-mail cair, ninguém sem TOTP loga (daí a chave de rollback). A #312 tem escopo reduzido: o e-mail de novo dispositivo já existe em `finishLogin`; sobra lista de sessões e "não fui eu".

## Capabilities

### New Capabilities
- `auth-email-login-otp`: segundo fator por código de e-mail em todo login (senha e OAuth), reenvio, limites e comportamento em falha.

### Modified Capabilities
(nenhuma; `two-factor-authentication`, `oauth-account-linking`, `auth-input-policy` e `auth-account-flows` vivem em changes ainda não arquivadas, não em `openspec/specs/`. A interação e a ordem estão em `design.md`)

## Impact

- **Backend**: `packages/backend/src/modules/auth/` (`auth.service.ts`, `auth.controller.ts`, `dto/`, specs), `shared/mail/mail.service.ts` (`sendLoginCodeEmail`), `shared/redis/redis.service.ts` (contador/armazenamento do código, se faltar), `config/env.schema.ts`.
- **Migrations**: nenhuma (estado só no Redis). **Env**: `AUTH_EMAIL_OTP_ENABLED` (e TTL se necessário); atualizar `.env*.example` via `devops`. Requer `REDIS_URL` (hoje opcional) quando a flag está ligada.
- **Frontend**: página/form de login, nova rota `/login/verificar`, `lib/api.ts`, `messages/*.json` (7 idiomas).
- **API**: `POST /auth/login` e o callback OAuth mudam de contrato (sem sessão no primeiro passo); nova `POST /auth/2fa/email/resend`. Consumidor conhecido: o frontend do projeto.
- **Dependências externas**: #163, #164 (SMTP em produção), #76, #312.
