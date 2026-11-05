## Context

O fluxo `pendingToken` (`purpose: '2fa-pending'`) e `POST /auth/2fa/login` já existem para o TOTP. O OTP por e-mail entra como segundo `method` do mesmo fluxo, sem criar fluxo paralelo. `MailService` (nodemailer) existe; `finishLogin` já envia o aviso de novo dispositivo.

## Decisões

1. **Reaproveitar o `pendingToken`** com `method: 'email' | 'totp'` no payload. Alternativa descartada: endpoint e token novos (duplica regra de ownership e expiração).
2. **Estado só no Redis**, sem migration: `auth:login-otp:{userId}` guarda hash do código, tentativas e contadores de reenvio, com TTL 10 min. Alternativa descartada: tabela no Postgres (migration e limpeza sem ganho). Código gerado com `crypto.randomInt`, comparado com `shared/crypto/timing-safe-equal.ts`.
3. **`shared/redis/redis.service.ts` só tem `claimOnce`** (conferido na main). As tasks estendem o serviço com o que faltar (gravar valor com TTL, incrementar contador, apagar), reaproveitando o que `harden-two-factor` criar se já estiver mergeado; não criar um segundo cliente Redis.
4. **OAuth sem token na URL**: cookie `httpOnly` `login_pending` (`SameSite=Lax`, path `/auth`) e redirect para `/login/verificar`. **Contrato a confirmar**: `fix-oauth-account-takeover` já define o cookie de 5 min do `pendingToken` e o redirect `/login?requires2fa=1` para contas com TOTP; esta change assume reaproveitar esse cookie e esse parâmetro (TOTP continua em `?requires2fa=1`; só o caminho por e-mail vai a `/login/verificar`). Se o nome ou o TTL do cookie mudar lá, ajustar aqui antes de implementar.
5. **Falha de envio fecha** (503, sem bypass). Risco aceito: sem SMTP, ninguém sem TOTP loga. Mitigação: `AUTH_EMAIL_OTP_ENABLED` como rollback de emergência, documentado como não-normal.
6. **Reenvio** invalida o código anterior; resposta idêntica com ou sem pendência para não vazar existência de conta.

## Ordem das changes em `auth/`

As quatro changes vizinhas recomendam a mesma sequência; esta entra no passo 6:

1. Arquivar `fix-session-token-uniqueness`.
2. `fix-oauth-account-takeover` (cookie do `pendingToken` e `issueTwoFactorChallenge`).
3. `harden-two-factor` (`jti` de uso único e serviço Redis).
4. `enforce-account-deactivation`.
5. `harden-auth-input-policy`.
6. **`add-email-login-otp` (esta)**: muda comportamento de login e OAuth, por isso vai antes do refactor.
7. `split-auth-service` por último: refactor sem mudança de comportamento, seus testes de caracterização devem fixar o comportamento já com OTP. Todas mexem em `auth.service.ts` e `auth.controller.ts`; rodar em paralelo gera conflito.

## Riscos e dependências

- **SMTP em produção**: #163 (SPF/DKIM/DMARC e captura em dev/CI) e #164 (camada única de envio, fila, retry). Ligar o OTP em produção só com ambos, senão há atraso e perda de código. Em dev/CI usar captura (Mailpit).
- **#76**: cadastro sem verificação de e-mail; o código no login não a substitui.
- **#312**: o e-mail de novo dispositivo já existe em `finishLogin`; o escopo da #312 cai para lista de sessões e "não fui eu". Comentar na #312 depois do merge.
- **Redis opcional hoje** (`REDIS_URL` opcional no Zod): com a flag ligada, a ausência de Redis deve falhar fechado na inicialização ou no login, não permitir bypass.
- Muda o login de todos: avisar na UI e no changelog.

## Migração

Sem migration. Ordem de entrega: backend com flag `false` por padrão em produção até #163/#164, depois frontend, depois ligar.

## Perguntas abertas

- Confirmar o contrato do cookie e do `?requires2fa=1` com `fix-oauth-account-takeover` (decisão 4).
- Padrão da flag em produção: `true` (como especificado) com ligação operacional só após #163/#164.
