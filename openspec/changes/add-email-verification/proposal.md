# Proposal

Issue: #76 (épico #430). Depende de #23 (`emailVerifiedAt`, já na base) e absorve um item de #40 (ver "Relação com #40").

## Why

Conferido em `chore/mvp-integracao` (85199ae):

1. **Cadastro sem prova de posse do e-mail.** `AuthService.register` (`auth/auth.service.ts:168-197`) cria a conta, dá plano FREE e abre sessão na hora. Quem cadastra o e-mail de outra pessoa ocupa o endereço, e os e-mails da plataforma (alerta de login, código do Telegram, chamados) passam a cair na caixa dessa pessoa.
2. **E-mail sensível à caixa.** `RegisterDto`, `LoginDto` e `ForgotPasswordDto` só têm `@IsEmail()`; `User.email` é `@unique` (`prisma/schema.prisma:13`) e todas as buscas usam `findUnique({ where: { email } })` (`auth.service.ts:58,171,245,422`, `telegram-bot.service.ts:305`). `Ana@x.com` e `ana@x.com` viram duas contas, o que também dribla o limite de plano.
3. **Cadastro revela se o e-mail existe:** responde `409 Usuário já existe` (`auth.service.ts:174-176`).

## What Changes

- **E-mail normalizado** (`trim().toLowerCase()`) por um helper único `normalizeEmail`: `@Transform` nos DTOs de cadastro, login e esqueci-a-senha, `oauthLogin` (perfil do provedor) e `/vincular` do Telegram. Migration de dados põe `User.email` em minúsculas e **aborta sem alterar nada** se houver colisão.
- **Cadastro com resposta única e sem sessão.** `POST /auth/register` responde `202` com a mesma mensagem para e-mail novo e já cadastrado, sem cookie. E-mail novo: cria a conta sem plano e envia o link de verificação. E-mail existente: envia "você já tem conta, use Esqueci minha senha". Envio sem `await`, como já faz `forgotPassword`. `P2002` numa corrida vale como "já existe".
- **Verificação por link.** Token JWT `purpose: 'email-verify'` (`sub` = id, `email`), validade de 24 h, mesmo segredo e padrão do `2fa-pending`. `POST /auth/verify-email { token }` preenche `emailVerifiedAt`, atribui o plano FREE (se ainda não tiver) e **não** abre sessão.
- **Login barrado sem verificação.** Senha correta com `emailVerifiedAt` nulo devolve `{ requiresEmailVerification: true }` sem sessão (mesmo formato do `requires2FA`) e reenvia o link, no máximo 1 a cada 5 min por conta (`RedisService.claimOnce`). Vale também para `oauthLogin` de conta não verificada (Microsoft e Meta nunca afirmam verificação). Por isso não existe endpoint de reenvio.
- **Frontend:** o cadastro leva a `/login?registered=1` com aviso; o login mostra "confirme seu e-mail" quando recebe `requiresEmailVerification`; a nova página `/verify-email?token=` confirma e leva ao login. Textos nos 7 arquivos de `messages/`.

## Relação com #40 (`harden-auth-input-policy`)

O item "Registro com resposta única" de #40 passa para esta change: sem sessão no cadastro, a resposta muda de qualquer jeito, e fazer as duas coisas separadas mexeria duas vezes no mesmo contrato. O resto de #40 continua lá: tempo do login, política de senha 10-128 e limite por e-mail. Uma tarefa atualiza o `proposal.md` de #40.

## Fora de escopo

- Limpeza de contas nunca verificadas. Quem cadastrou o e-mail de outra pessoa perde a conta quando o dono usa "Esqueci minha senha": o reset já prova o e-mail e apaga vínculos OAuth (`auth.service.ts:493-511`).
- Troca de e-mail no perfil (não existe hoje), `StatusSubscriber.email`, índice funcional `lower(email)` (o Prisma não modela, ver `design.md`), CAPTCHA, código OTP por e-mail (#322).

## Capabilities

### New Capabilities
- `account-email`: e-mail da conta normalizado, verificado antes da primeira sessão e cadastro sem enumeração.

## Impact

- **API:** `POST /auth/register` muda de `201` + cookie + usuário para `202` + mensagem. `POST /auth/login` e o callback OAuth ganham a resposta `requiresEmailVerification`. Novo `POST /auth/verify-email`. Consumidor conhecido: o frontend do projeto.
- **Banco:** 1 migration só de dados (sem DDL). **Env:** nenhuma nova (usa `JWT_SECRET`, `FRONTEND_URL`, Redis).
- **Backend:** `auth/{auth.service,auth.controller}.ts`, `auth/dto/{register,login,forgot-password}.dto.ts`, `auth/utils/normalize-email.ts` (novo), `shared/mail/mail.service.ts` (+2 métodos), `telegram-bot/telegram-bot.service.ts`.
- **Frontend:** `components/auth/{auth-provider,login-form,register-form}.tsx`, `app/verify-email/page.tsx` (novo), `messages/*.json`.
- **Contas já existentes:** quem entrou por senha e nunca redefiniu a senha tem `emailVerifiedAt` nulo. No próximo login recebe o link e precisa clicar antes de entrar. Ver a pergunta em aberto 1 no `design.md`.
