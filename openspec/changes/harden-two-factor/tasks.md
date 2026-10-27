# Tasks

Grupos 0 a 3 e 5 são do agente `backend`; o grupo 4 é do agente `frontend`. Comandos de `yarn` rodam no Windows (ver `CLAUDE.md` da raiz). Testes ficam ao lado do código. Nenhum valor de segredo, segredo TOTP ou código de backup real entra em teste, log ou doc: usar valores gerados no próprio teste.

## 0. Pré-condições

- [ ] 0.1 Confirmar a ordem do `proposal.md` (`fix-oauth-account-takeover` antes desta; `split-auth-service` depois). Verificar com `openspec list`
- [ ] 0.2 Linha de base verde. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth` (anotar o total)

## 1. Schema, migration e serviço de Redis (sem mudança de comportamento)

- [ ] 1.1 Adicionar `twoFactorPendingSecret String?` e `twoFactorLastStep Int?` ao `User`. Gerar só o arquivo: `yarn --cwd packages/backend prisma migrate dev --create-only --name add_two_factor_pending_and_last_step`. Se o Prisma propuser **reset** por drift, abortar; nunca aceitar. Verificar com `git diff --stat packages/backend/prisma` (SQL com apenas dois `ADD COLUMN`)
- [ ] 1.2 Aplicar e regenerar o client. Verificar com `yarn --cwd packages/backend prisma migrate deploy` e `yarn --cwd packages/backend prisma:generate && yarn --cwd packages/backend type-check`
- [ ] 1.3 Teste primeiro, depois `shared/redis/redis.module.ts` e `attempt-limiter.service.ts` (`isBlocked`, `registerFailure`, `reset`, `claimOnce`, ver `design.md`), com `REDIS_URL` lido via `ConfigService`. O teste do serviço usa um cliente `ioredis` falso e cobre: contador sobe e expira, `claimOnce` devolve `true` só na primeira vez, erro do cliente propaga (falha fechada). Verificar com `yarn --cwd packages/backend test --testPathPattern=attempt-limiter`

## 2. Testes que reproduzem as falhas (escrever antes do código; TODOS devem falhar agora)

- [ ] 2.1 Novo `auth/two-factor.service.spec.ts`, bloco `setup`/`enable`: `setup` não chama `user.update` com `twoFactorEnabled` nem altera `twoFactorSecret`; `enable` sem pendente responde 400 mesmo com segredo ativo; `enable` promove o pendente numa `$transaction`. Verificar com `yarn --cwd packages/backend test --testPathPattern=two-factor.service` e confirmar que "setup não derruba o 2FA" falha porque o código atual grava `twoFactorEnabled: false`
- [ ] 2.2 Mesmo arquivo, bloco `verifyCode`: código de backup atômico (mock de `updateMany` devolvendo `{ count: 1 }` e depois `{ count: 0 }`, duas chamadas em `Promise.all`, exatamente uma `true`), backup de outro usuário, replay de TOTP (mesmo código duas vezes, a segunda `false`), bloqueio na sexta tentativa mesmo com código certo (429), sucesso zera o contador, Redis lançando erro. Verificar com `yarn --cwd packages/backend test --testPathPattern=two-factor.service` e confirmar a falha dos casos de concorrência, replay e bloqueio
- [ ] 2.3 Em `auth/auth.service.spec.ts`: `completeTwoFactorLogin` rejeita `pendingToken` reutilizado (`claimOnce` devolvendo `false`), aceita de novo depois de um código errado, rejeita JWT sem `jti`; atualizar a fixture de `jwtService.verify` para incluir `jti`. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.service` e confirmar a falha de "reuso do `pendingToken`"
- [ ] 2.3a Em `auth/auth.service.spec.ts`, teste de que `GET /auth/me` (`validateUser`) não devolve `twoFactorSecret`, `twoFactorPendingSecret` nem `twoFactorLastStep`. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.service` e confirmar a falha (as duas colunas novas vazam hoje)
- [ ] 2.4 Em `auth/auth.controller.spec.ts`: `POST /auth/2fa/setup` sem corpo (400), com senha errada (401), com 2FA ativo sem `code` (400), com tudo certo (QR), conta sem senha e sem 2FA (QR sem senha). Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.controller` e confirmar a falha

## 3. Correção (backend)

- [ ] 3.1 `TwoFactorService`: `setup(userId, email, reauth)` guardando só o pendente e aplicando a reautenticação; `enable` contra o pendente com promoção em `$transaction`; `disable` limpando pendente e `twoFactorLastStep`. `dto/two-factor.dto.ts` ganha `SetupTwoFactorDto` (`password` e `code` opcionais, `@IsString()`, `@MaxLength(128)`), e `auth.controller.ts` o recebe em `2fa/setup`. Verificar com `yarn --cwd packages/backend test --testPathPattern=two-factor.service`
- [ ] 3.2 `verifyCode`: bloqueio por usuário via `AttemptLimiterService` (constantes nomeadas: 5 falhas, 900 segundos), step TOTP com gravação atômica (conferir primeiro a API do `otplib` instalada, ver `design.md`, decisão 4), backup code com `updateMany` e `count === 1`. Verificar com `yarn --cwd packages/backend test --testPathPattern=two-factor.service` (tudo verde)
- [ ] 3.3 `AuthService`: `jti` no `pendingToken` (em `issueTwoFactorChallenge` se `fix-oauth-account-takeover` já foi aplicada, senão em `login`), `claimOnce(jti)` depois do código aceito em `completeTwoFactorLogin`, e `sanitizeUser` removendo `twoFactorPendingSecret` e `twoFactorLastStep`; registrar `RedisModule` em `AuthModule`. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth`
- [ ] 3.4 Type-check, lint sem reescrever e suíte completa. Verificar com `yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check && yarn --cwd packages/backend test`

## 4. Frontend (agente `frontend`)

- [ ] 4.1 Localizar quem chama `/auth/2fa/setup` (`grep -rn "2fa/setup" packages/frontend/src`). Teste primeiro: o passo de configurar o 2FA pede a senha (e o código, quando o 2FA já está ativo) antes de mostrar o QR. Verificar com `yarn --cwd packages/frontend test <arquivo do componente>` (falha)
- [ ] 4.2 Implementar o envio de `password` e `code` e os textos em `messages/`; mensagem própria para 429 ("muitas tentativas, tente mais tarde"). Verificar com `yarn --cwd packages/frontend test && yarn --cwd packages/frontend type-check`

## 5. Verificação final

- [ ] 5.1 Contra o backend rodando (`yarn dev:backend`, Postgres e Redis em `127.0.0.1`) e um usuário de teste com 2FA: `POST /auth/2fa/setup` com só o cookie responde 400 e `GET /auth/me` ainda mostra `twoFactorEnabled: true`; seis códigos errados seguidos em `/auth/2fa/login` resultam em 429 na sexta; dois `curl` paralelos com o mesmo código de backup devolvem um 200 e um 401. Verificar com `curl -i` registrando só status e cabeçalhos (sem cookies reais nem códigos no relatório)
- [ ] 5.2 Executar a skill `security-review` sobre o diff. Verificar com o relatório sem achado aberto em reautenticação, bloqueio, replay, concorrência e vazamento de campos; qualquer achado volta para a correção

## Workflow follow-up

- `qa` repete 5.1 no navegador (ativar, reconfigurar, perder e usar código de backup) e confere que o app autenticador antigo continua funcionando se o `setup` for abandonado antes do `enable`.
- Análise do `devops`: nenhuma variável nova, mas confirmar que `REDIS_URL` está definido em produção (o fallback local não serve em contêiner) e que a migration roda com `prisma migrate deploy`.
- Futuras: exigir código em `/auth/2fa/disable`, e-mail de aviso ao mudar o 2FA. Arquivar esta change depois da revisão e antes de `split-auth-service`.
