# Design

## Decisão 1: token de verificação em JWT, sem tabela

O token é `jwtService.sign({ sub, email, purpose: 'email-verify' }, { expiresIn: '24h', secret: JWT_SECRET })`, o mesmo padrão do `2fa-pending` (`auth.service.ts:92`). Na verificação o serviço confere `purpose`, a validade e se `email` do token ainda é o e-mail do usuário.

- Sem migration nem limpeza de tokens velhos.
- O token pode ser usado mais de uma vez. Não faz mal: verificar de novo não muda nada (`emailVerifiedAt` só é gravado se ainda for nulo).
- Por que não reusar `PasswordResetToken`: aquele token é de uso único e redefine a senha. Misturar os dois propósitos complica o modelo sem ganho.

## Decisão 2: login devolve `requiresEmailVerification` em vez de erro

O código já usa esse formato para o 2FA (`{ requires2FA: true, pendingToken }`, que o `auth-provider.tsx:102` trata), e não há convenção de `code` nos erros da API. A resposta só aparece **depois** da senha correta (ou do OAuth aceito), então não revela se a conta existe. O reenvio do link acontece nessa mesma chamada, limitado por `RedisService.claimOnce('auth:verify-resend:<userId>', 300)`. Assim não precisa de endpoint de reenvio, que seria mais uma porta para enumerar e-mails. Se o Redis falhar, o reenvio é pulado e registrado no log, e o login continua respondendo `requiresEmailVerification`.

## Decisão 3: plano FREE na verificação, não no cadastro

`assignFreePlan` sai de `register` e vai para `verifyEmail`, chamado só quando `emailVerifiedAt` passa de nulo para preenchido (o método já é um `upsert` idempotente em `PlanAccessService`). No `oauthLogin`, conta nova do Google (`emailVerified: true`) continua recebendo o plano na hora. Conta nova de Microsoft/Meta recebe o plano na verificação. A indicação (`recordReferralSignup`) continua no cadastro: só grava um vínculo, não dá benefício.

## Decisão 4: normalização no código, não no banco

O helper `normalizeEmail(v) = v.trim().toLowerCase()` roda em toda **entrada** que vira busca ou gravação de `User.email`. A migration põe em minúsculas o que já está gravado. Não haverá índice funcional `UNIQUE (lower(email))`: o Prisma não o representa no `schema.prisma`, e o próximo `migrate dev` iria acusar drift ou apagá-lo.
shortcut: a unicidade sem caixa depende de toda gravação passar pelo helper. Se surgir outro caminho que grava e-mail (troca de e-mail, admin), cobrir com teste ou passar a usar `citext`.

`toLowerCase()` sem normalização Unicode: o `@IsEmail()` do class-validator já recusa a maior parte do que não é ASCII na parte local, e é isso que importa aqui.

## Migration

`prisma/migrations/<timestamp>_normalize_user_email/migration.sql`, só dados:

1. Bloco `DO $$` que conta os grupos com `lower(trim(email))` repetido. Se houver algum, `RAISE EXCEPTION` com a **quantidade** (nunca os e-mails), e a transação é desfeita sem alterar nada.
2. `UPDATE "User" SET email = lower(trim(email)) WHERE email <> lower(trim(email));`

Se abortar, um humano resolve as duplicatas antes de reaplicar. Antes do lançamento a expectativa é zero colisões. Passa pelo agente `migrations` e roda com `prisma migrate deploy`, nunca `reset`.

## Riscos

- **Usuário atual fica sem entrar até clicar no link.** Mitigação: o link é reenviado no próprio login, e o e-mail sai pela fila `email-outbound`, com retry. Se o SMTP de produção estiver quebrado, ninguém novo entra. Por isso o envio real de teste do `GO_LIVE.md` §4 passa a ser **bloqueador**.
- **Mudança de contrato do cadastro:** backend e frontend precisam ir no mesmo deploy.
- **Verificação de tempo no cadastro:** o caminho "e-mail novo" grava no banco e o "existente" não. Fica a mesma limitação já registrada em #40, e o hash da senha roda nos dois caminhos.

## Perguntas em aberto

1. **Já existem usuários reais em produção?** Se sim, todos os que entraram por senha vão precisar confirmar o e-mail no próximo login. Alternativa: marcar como verificadas as contas criadas antes do deploy. Isso reabre o pré-sequestro OAuth do #23 para essas contas e eu **não recomendo**.
2. **Microsoft/Meta:** conta criada por esses provedores precisa confirmar o e-mail antes da primeira sessão (proposta atual, coerente com o aceite da #76)? A alternativa é deixar entrar e só bloquear o vínculo com outra conta, que já é o comportamento atual.
3. **Absorver o "registro com resposta única" de #40** nesta change (proposta) ou esperar #40?

## Execução

- **Comandos** (Node pelo PowerShell, um passo pesado por vez, jest sempre com `--maxWorkers=2`):
  - `yarn --cwd packages/backend test --maxWorkers=2 --testPathPattern="auth|normalize-email|mail|telegram-bot.service"`
  - `yarn --cwd packages/backend type-check` · `yarn --cwd packages/backend lint:check`
  - `yarn --cwd packages/frontend test --maxWorkers=2 register-form login-form verify-email auth-provider` · `yarn --cwd packages/frontend type-check`
  - Migration: `yarn --cwd packages/backend prisma migrate deploy` contra o Postgres local em `127.0.0.1`
- **Testes:** jest (backend `*.spec.ts`, frontend `*.test.tsx`) ao lado do arquivo testado. Cada cenário do `spec.md` vira ao menos um caso; o teste é escrito primeiro e precisa falhar.
- **Sempre:** resposta genérica igual nos caminhos que poderiam enumerar; e-mail nunca no log; textos nos 7 idiomas.
- **Perguntar antes:** qualquer DDL além da migration de dados, nova dependência, mexer em `.env` real.
- **Nunca:** backfill de `emailVerifiedAt` sem decisão do dono, sessão aberta por clique no link, `prisma migrate reset`.
