# Autenticação (BR-AUTH)

Cadastro, login, sessão, senha, 2FA e login social. Papéis e desativação de conta: [USERS_AND_PERMISSIONS.md](USERS_AND_PERMISSIONS.md).
Guia geral (parcialmente desatualizado, ver Inconsistências): [../../SECURITY.md](../../SECURITY.md).

Código: `modules/auth/` (`auth.service.ts`, `auth.controller.ts`, `two-factor.service.ts`, `strategies/*`,
`guards/*`, `utils/password.util.ts`), `app.module.ts`, `main.ts`, `config/trust-proxy.ts`. Modelos: `User`,
`Session`, `PasswordResetToken`, `TwoFactorBackupCode`, `OAuthAccount` (`prisma/schema.prisma:10-56,75-84,174-214,606-616`).
Testes: `auth.service.spec.ts` (**AS**), `auth.controller.spec.ts`, `test/app.e2e-spec.ts`.

## Regras críticas (forma completa)

### BR-AUTH-001 — Toda rota exige login e tem limite de taxa, salvo exceção explícita

- **Domínio:** Autenticação · **Tipo:** técnica · **Status:** implementada · **Prioridade:** P0
- **Descrição:** `JwtAuthGuard` e `ThrottlerGuard` são guards globais; só `@Public()` dispensa o login. Dois
  throttlers rodam em toda rota (`default` 120/min e `api-key` 60/min por IP; teto efetivo 60/min), com estado no
  Redis.
- **Objetivo de negócio:** rota nova nasce protegida.
- **Rotas públicas (prefixo `/api/v1`):** `auth/register|login|2fa/login|forgot-password|reset-password`, callbacks
  OAuth; `status*`; `legal/terms` (GET); `products` e `categories` (GET); `payments/plans`;
  `payments/webhooks/mercadopago`; `telegram-bot/webhook`; `discord-bot/interactions`; `referrals/validate`;
  `r/:id`; `automation/posts/feed/public`; `automation/tiktok/callback`. A API por chave (`public-api/*`) é
  `@Public` para o JWT, mas exige `X-API-Key`.
- **Fluxos alternativos:** webhooks de pagamento e `GET status` pulam os dois throttlers.
- **Impacto na API:** toda rota.
- **Evidência:** `app.module.ts:43-87,116-125`; `auth/guards/jwt-auth.guard.ts:13-19`.
- **Cenários de teste:** existentes `test/app.e2e-spec.ts:40`; `trust-proxy.spec.ts:77,86`. Falta: teste que lista as
  rotas `@Public` e falha se surgir uma nova não aprovada.

### BR-AUTH-007 — Recuperação de senha sem revelar a conta

- **Domínio:** Autenticação · **Tipo:** técnica · **Status:** parcial · **Prioridade:** P1
- **Descrição:** `forgot-password` responde sempre a mesma mensagem; só usuário ativo recebe token (32 bytes,
  guardado como SHA-256, válido 30 min; tokens anteriores apagados). `reset-password` exige token não usado e não
  vencido, marca como usado e apaga os outros tokens e **todas** as sessões, numa transação.
- **Objetivo de negócio:** recuperar acesso sem permitir enumeração nem reaproveitar token.
- **Ator:** visitante.
- **Fluxos alternativos:** falha do SMTP é engolida; 5 tentativas/min por IP.
- **Lacuna:** o tempo de resposta difere entre e-mail existente e inexistente (#95).
- **Impacto no banco:** `PasswordResetToken`, `Session`, `AuditLog`.
- **Impacto na API:** `POST /auth/forgot-password`, `POST /auth/reset-password`.
- **Evidência:** `auth/auth.service.ts:33,389-457`.
- **Cenários de teste (faltam todos):** token vencido → 400; token usado → 400; reset revoga sessões; resposta igual
  para e-mail inexistente.

### BR-AUTH-009 — Segundo fator (TOTP) não pode ser desligado nem contornado com a sessão roubada

- **Domínio:** Autenticação · **Tipo:** técnica (segurança) · **Status:** parcial · **Prioridade:** P0 ·
  **Candidata a OpenSpec** (change `harden-two-factor`, não implementada)
- **Descrição:** com 2FA ligado, o login devolve um `pendingToken` (JWT de 5 min) e só cria sessão após o código TOTP
  ou um dos 10 códigos de backup; desligar exige a senha.
- **O que existe:** segredo cifrado (AES-256-GCM); ativar exige código válido; backup codes de 40 bits em SHA-256;
  desligar exige senha.
- **Já protegido:** `POST /auth/2fa/setup` é recusado (400) com o 2FA ligado, então a sessão sozinha não o desliga
  nem troca o segredo; `enable` e `disable` têm limite próprio de 5/min.
- **Lacunas (verificadas):** com o 2FA desligado, `setup` não pede senha: quem roubou a sessão pode ativar o próprio
  autenticador. Login social não pede 2FA
  (`auth.service.ts:278`). Sem limite de códigos errados por conta (só 5/min por IP); código TOTP reaproveitável; um
  backup code pode ser usado duas vezes em paralelo (lê e depois atualiza); `pendingToken` reutilizável por 5 min.
- **Impacto no banco:** segredo pendente separado do ativo; contador de falhas; último passo TOTP usado.
- **Impacto na API:** `POST /auth/2fa/setup|enable|disable|login`; callbacks OAuth.
- **Evidência:** `auth/two-factor.service.ts:8,22-117`; `auth/auth.service.ts:35,78-119,145-157,278`.
- **Cenários de teste:** existentes AS:132,263,272. Faltam: mesmo código TOTP
  duas vezes → segunda recusada; backup code em duas requisições simultâneas → uma passa; OAuth com 2FA → pede código.

### BR-AUTH-010 — Login social não assume conta existente sem e-mail verificado

- **Domínio:** Autenticação · **Tipo:** técnica (segurança) · **Status:** contraditória · **Prioridade:** P0 ·
  **Candidata a OpenSpec** (change `fix-oauth-account-takeover`, não implementada)
- **Descrição:** O login OAuth é só Google (Microsoft e Meta removidos); ele só pode entrar numa conta existente se o provedor confirmou o e-mail e o
  dono da conta já provou o e-mail.
- **Comportamento atual:** sem vínculo prévio, o login social procura usuário pelo e-mail e **entra nele direto**
  (`auth.service.ts:235-242`, conferido); não lê `email_verified` do provedor; não há `emailVerified` no schema; as
  estratégias não usam `state`/PKCE. Permite tomada prévia de conta (quem cadastra com o e-mail da vítima ou controla
  uma conta social com esse e-mail).
- **Ator:** visitante via OAuth.
- **Fluxos alternativos (desejados):** e-mail não verificado → não vincula, pede login com senha e confirmação.
- **Atualização (2026-12-12, branch `feat/oauth-vinculo-email`):** Google sem e-mail verificado → recusa, sem e-mail enviado. Google verificado e
  conta local verificada → vínculo automático. Google verificado e conta local **sem** `emailVerifiedAt` → nada é vinculado; um link de uso
  único (30 min, só o hash guardado, `OAuthLinkToken`, no máximo 3 e-mails por conta por hora) vai ao e-mail da conta, e
  `POST /auth/oauth/confirm-link` cria o vínculo, marca o e-mail, **zera a senha e revoga sessões e resets** (pré-sequestro) e abre a
  sessão pelo caminho normal (2FA respeitado). Tela do front (`/auth/vincular?token=`) ainda a fazer. Status da regra continua a cargo do dono.
- **Impacto no banco:** `User.emailVerifiedAt`; `OAuthAccount` já existe.
- **Impacto na API:** callback `auth/google/callback`.
- **Evidência:** `auth/auth.service.ts:217-283`; `auth/strategies/*.strategy.ts`.
- **Cenários de teste:** existente AS:356 (só usuário novo). Faltam: e-mail existente + provedor sem verificação →
  sem vínculo; com verificação + conta verificada → vincula; parâmetro `state` ausente → 401.

## Demais regras (forma compacta)

| ID | Nome | Status | Prior. | Regra / comportamento | Evidência | Testes |
|---|---|---|---|---|---|---|
| BR-AUTH-002 | Sessão | implementada | P0 | JWT de 7 dias com `jti` aleatório; SHA-256 do token em `Session` (`@unique`); `JwtStrategy` exige sessão viva; token só no cookie `access_token` (httpOnly, SameSite strict, secure em produção), nunca no corpo. Sem refresh token | `auth/auth.service.ts:34,305-315,503-528`; `strategies/jwt.strategy.ts:15,31-44`; `auth.controller.ts:277-284` | AS:227,241,381,386; `auth.controller.spec.ts:58,80` |
| BR-AUTH-003 | Cadastro | implementada | P1 | `202` com a mesma mensagem para e-mail novo e já cadastrado (sem enumeração, #40), sem sessão e sem plano; papel USER, perfil vazio, auditoria. O plano FREE e o login só vêm depois do link de verificação (`POST /auth/verify-email`, JWT `email-verify` de 24 h); login/OAuth de conta não verificada devolve `requiresEmailVerification` e reenvia o link no máximo a cada 5 min (#76) | `auth/auth.service.ts` (`register`, `verifyEmail`, `blockUnverified`) | `auth.service.spec.ts` |
| BR-AUTH-004 | Política de senha | contraditória | P1 | Mínimo 6, sem máximo, no cadastro, reset e troca; `SECURITY.md` diz 8; change `harden-auth-input-policy` propõe 10-128 | `auth/dto/register.dto.ts:6,13`; `reset-password.dto.ts:8`; `change-password.dto.ts:8` | sem teste |
| BR-AUTH-005 | Hash de senha | implementada | P0 | Argon2id; hash bcrypt antigo é aceito e regravado em Argon2id no login. `SECURITY.md` ainda diz bcrypt | `auth/utils/password.util.ts:5,11-19`; `auth.service.ts:70-76` | sem teste do rehash |
| BR-AUTH-006 | Limite de tentativas | parcial | P1 | 5/min por IP em cadastro, login, 2FA, esqueci, reset e troca; 10/min no avatar. Sem bloqueio por conta; `LoginAttempt`, `UserIpSession`, `RequestLog` existem no schema e ninguém usa | `auth/auth.controller.ts:59,80,103,144,156,167,244`; `prisma/schema.prisma:836,871,892` | sem teste |
| BR-AUTH-008 | Troca de senha | implementada | P2 | Exige senha atual; conta só OAuth → 400; revoga as outras sessões; e-mail e auditoria | `auth/auth.service.ts:463-501` | AS:393,410,425 |
| BR-AUTH-011 | Login igual para usuário inexistente e senha errada | parcial | P2 | Mesma mensagem 401; tempo de resposta difere (sem hash fictício) | `auth/auth.service.ts:53-68` | AS:81,89 |
| BR-AUTH-012 | E-mail normalizado | ausente | P1 | E-mail usado como veio: `Ana@x.com` e `ana@x.com` são contas diferentes (#76) | `auth/auth.service.ts:56,162,237,390` | sem teste |
| BR-AUTH-013 | Alerta de novo dispositivo | implementada | P3 | IP e UA nunca vistos → auditoria `NEW_DEVICE_LOGIN` + e-mail | `auth/auth.service.ts:121-136,562-580` | AS:152,177 |
| BR-AUTH-014 | Logout | implementada | P2 | Limpa o cookie e apaga a sessão do token | `auth/auth.service.ts:285-299` | `auth.controller.spec.ts:98` |
| BR-AUTH-015 | Avatar | implementada | P3 | Até 5 MB; tipo pelos bytes (JPEG/PNG/WEBP), ignora o mimetype do cliente; nome UUID | `auth/auth.controller.ts:47,244-269`; `auth/utils/image-signature.util.ts` | sem teste |
| BR-AUTH-016 | IP real do cliente | parcial | P0 | `trust proxy = TRUST_PROXY_HOPS` (0-10, padrão 0). Produção com 0 atrás do nginx põe todos no mesmo balde (5 logins/min para todo mundo); com 1 e a porta 3001 publicada, `X-Forwarded-For` é forjável (#25) | `main.ts:20`; `config/trust-proxy.ts:6`; `config/env.schema.ts:40`; `docker-compose.prod.yml:52-55` | `trust-proxy.spec.ts:66,77,86` |
| BR-AUTH-017 | Código por e-mail em todo login | ausente (planejada) | P3 | Change `add-email-login-otp` (#322) sem código | — | — |
| BR-AUTH-018 | Resposta sem segredo | implementada | P0 | `sanitizeUser` remove `password` e `twoFactorSecret` | `auth/auth.service.ts:530-533` | AS:105 |

## Inconsistências (doc × código)

- `SECURITY.md`: bcrypt 10 rounds (código: Argon2id); `JWT_EXPIRATION`/`JWT_REFRESH_EXPIRATION` (não existem; 7 dias
  fixo, sem refresh, #65); login 5 por 15 min (código: 5 por 60 s); senha mínima 8 (código: 6); `JWT_SECRET` ≥ 32
  (schema: 16); `CsrfGuard` e `x-csrf-token` (não existem; proteção só pelo SameSite strict).
- `IP_SECURITY_IMPLEMENTATION.md`: bloqueio por força bruta, novo IP exigindo 2FA e histórico de IPs são roadmap; só
  o schema existe. `auth/examples/ip-validation-usage.example.ts` chama serviços que não existem (#11).

## Riscos de negócio

1. Tomada de conta por login social (BR-AUTH-010).
2. Sessão roubada desliga o 2FA (BR-AUTH-009).
3. Bloqueio coletivo de login atrás do proxy (BR-AUTH-016).
4. Contas duplicadas por caixa do e-mail e cadastro sem verificação (BR-AUTH-012, BR-AUTH-003).

## Dúvidas para decisão humana

- Verificação de e-mail no cadastro (a correção do OAuth depende dela)?
- Código por e-mail em todo login: custo de UX e dependência do SMTP aceitáveis?
- Política de senha: 8 ou 10 a 128 caracteres?
