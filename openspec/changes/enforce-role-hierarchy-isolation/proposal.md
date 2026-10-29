# Proposal

## Why

Pedido do dono: "uma tarefa para segurança de hierarquia e nenhum tipo de usuário deve se misturar com outro". Hoje a separação entre `USER`, `SUPPORT`, `ANALYST` e `ADMIN` funciona rota a rota, mas depende de disciplina manual e não há uma matriz única nem teste que a garanta. Tudo abaixo foi conferido lendo o código (paths a partir de `packages/backend/`).

**O que já está certo (não mexer, só travar com teste):**

- `enum Role` (`prisma/schema.prisma:539-544`) tem `USER`, `ADMIN`, `SUPPORT`, `ANALYST`. `ANALYST` entrou pela migration `20261008010000_add_support_analyst_roles`; os 3 usos de `@Roles('ADMIN', 'ANALYST')` (`analytics.controller.ts:15`, `sales-posts.controller.ts:25` e a política do bot do Discord) **não são defeito**.
- O cadastro e o OAuth fixam `role: 'USER'` (`auth.service.ts:176` e `:226`); `RegisterDto` e `UpdateProfileDto` não têm `role`, e o `ValidationPipe` global usa `whitelist` + `forbidNonWhitelisted` (`main.ts:57-61`), então `role` no corpo vira 400.
- `RolesGuard` (`auth/guards/roles.guard.ts`) relê o papel no banco a cada requisição, não confia na claim do JWT. `PATCH /users/:id` é só `ADMIN`, proíbe auto-alteração (`users.service.ts:46-52`) e apaga as sessões do alvo quando o papel muda ou a conta é desativada.

**Lacunas reais:**

1. **O `RolesGuard` não é global.** Só roda onde o controller ou a rota declara `@UseGuards(RolesGuard)` (confirmado: `app.module.ts:111-119` registra só `JwtAuthGuard` e `ThrottlerGuard` como `APP_GUARD`). Um `@Roles('ADMIN')` sem `@UseGuards(RolesGuard)` não protege nada e nenhum teste falha. Hoje os 9 controllers com `@Roles` declaram o guard; nada impede o 10º de esquecer.
2. **Rota sem declaração de público.** Por contagem de `grep` há ~132 decorators de rota em 30 controllers; 31 têm `@Public()` em método, 5 controllers são `@Public()` na classe, 17 handlers têm `@Roles`. O resto (da ordem de 60 a 70, número exato a confirmar pelo teste) não declara nada e vira "qualquer usuário logado", inclusive `SUPPORT` e `ANALYST` agindo como usuário comum. É self-service legítimo na maioria (`activity`, `campaigns`, `affiliate-links`, `api-keys`, `notifications`, `payments`, `social-connections`, `GET/POST /support/tickets`, ...), mas só a leitura do código diz isso: uma rota nova de staff sem `@Roles` nasce aberta a todo logado. Não existe o "negar por padrão".
3. **`@Roles(...string[])` aceita qualquer texto** (`auth/decorators/roles.decorator.ts`); `@Roles('ADMn')` compila e nunca autoriza ninguém, ou quebra a verificação sem alarme. A lista de papéis também está duplicada à mão no bot do Discord (`discord-bot/domain/automation-log-access.policy.ts:8`) e em checagens ad hoc de service: `products.service.ts:41,207,224,343` (`assertAdmin`) e `feedback.service.ts:198`. A UI repete a matriz em `staff-sidebar.tsx` e nos `RequireRole`.
4. **Mudança de papel sem regras de hierarquia.** `UpdateUserDto` aceita qualquer `Role` (`dto/update-user.dto.ts`). O `ADMIN` pode criar outro `ADMIN`, rebaixar ou desativar outro `ADMIN`, e nada protege o **último** `ADMIN` ativo: com dois admins, cada um pode rebaixar o outro em requisições concorrentes e a plataforma fica sem administrador (a proibição de auto-alteração não cobre isso). Nenhuma regra de "papel maior que o meu" existe porque só há uma checagem de papel.
5. **Auditoria da mudança de papel é fraca.** `USER_ROLE_CHANGED` / `USER_DEACTIVATED` / `USER_ACTIVATED` (`users.service.ts:74-93`) gravam só ação, alvo e autor: sem IP, sem user agent (as colunas `AuditLog.ip` e `AuditLog.userAgent` existem e não são preenchidas aqui), sem papel anterior e novo (`AuditLog` não tem campo estruturado para isso). Issue #77 cobre a trilha em geral.
6. **Staff herda bypass de ownership em rota de usuário.** `DELETE /feedback/:id` (`feedback.service.ts:198`) deixa `ADMIN` apagar o feedback de qualquer um pela mesma rota do dono, sem auditoria. `GET /users` entrega `email` completo a `SUPPORT` (`USER_SUMMARY_SELECT`) e `GET /support/tickets/admin` entrega nome e e-mail do dono de cada chamado (`ADMIN_TICKET_SELECT`); a leitura por staff não é auditada (só o `respond` audita, sem IP). Como o e-mail da resposta de suporte é enviado pelo próprio sistema (`support.service.ts`, `mailService`), `SUPPORT` não precisa do e-mail completo para trabalhar um chamado.
7. **Saída com denylist.** `AuthService.sanitizeUser` (`auth.service.ts:507-510`) tira só `password` e `twoFactorSecret` da entidade Prisma e devolve o resto em `/auth/me`, login, registro e OAuth (inclui `telegramChatId`, `discordUserId`, `updatedAt`). Coluna segredo nova em `User` vazaria sem aviso. É dado do próprio usuário, mas é a entidade crua, não um DTO por público.
8. **Papel na claim do JWT.** `JwtStrategy.validate` repassa `payload.role` para `request.user.role`. Hoje nenhuma decisão de autorização lê esse campo (conferido por `grep`: o `RolesGuard` e os `findUnique` de `feedback`/`products`/`discord-bot` vão ao banco), mas o campo está ali, pode estar velho, e nada impede o próximo desenvolvedor de usá-lo.

**Frontend:** `app/admin/layout.tsx` e `app/staff/layout.tsx` usam `RequireRole`, um gate de UX por cliente (o próprio comentário do componente diz isso); `src/proxy.ts` só trata idioma e não protege rota. As telas conferidas dependem de rota protegida: `/staff/support` e `/admin/support` -> `/support/tickets/admin*`; `/admin/bots` -> `/automation/connections/admin` e `/automation/posts/admin/logs`; `terms-admin-notice` -> `/legal/terms/notify`; `/staff/support` busca usuários por `GET /users` (SUPPORT/ADMIN). **A confirmar:** `UsersList` (`/admin/users`), `ProductsList` (`/admin/products`) e `ReportsPage` (`/staff/analytics`) chamam rotas protegidas para as ações de staff.

Quem sente: o dono (um papel que vaza para outro é incidente), o usuário (dado pessoal visto por quem não precisa), a equipe (um admin trancado para fora ou uma rota esquecida sem papel).

Fora do que o pedido supunha: `ANALYST` **existe**, não há `role` aceito no cadastro, e não há `Roles` sem guard hoje; o risco é estrutural, não um buraco aberto agora (exceto os itens 4 e 6).

## What Changes

- **Matriz de papéis única e tipada** em um arquivo (`auth/permissions/role-matrix.ts`): `Role` do Prisma, posto de cada papel e a lista de papéis por capacidade de staff. `@Roles` passa a aceitar só `Role`. O bot do Discord e o `RolesGuard` leem a mesma constante. Sem herança implícita: o `ADMIN` aparece explícito em cada lista.
- **Negar por padrão, verificado por teste.** Novo decorator `@SelfService()` (rota de usuário dono, escopada por `userId`) ao lado de `@Public()` e `@Roles(...)`. Um teste percorre todos os controllers e falha se um handler não declarar exatamente um dos três, ou se tiver `@Roles` sem `RolesGuard` efetivo. As rotas atuais sem declaração são classificadas uma a uma.
- **Teste da matriz:** para cada rota com `@Roles`, cada papel fora da lista leva 403 e cada papel dentro passa, usando os metadados reais.
- **Regras de mudança de papel** em `UsersService.update`: só `ADMIN`; ninguém atribui papel de posto maior que o seu; ninguém muda o próprio papel (já existe); o último `ADMIN` ativo não pode ser rebaixado nem desativado, decidido dentro da mesma transação (corrida entre dois admins fecha). Resposta 409 com mensagem genérica de regra.
- **Auditoria da mudança de papel e de ativação** com IP, user agent, papel anterior e novo, gravada na mesma transação (usa o que a issue #77 entregar; ver `design.md`).
- **Staff sem bypass em rota de usuário:** `DELETE /feedback/:id` fica só do dono; a moderação do `ADMIN` ganha rota dedicada, `@Roles('ADMIN')` e auditada. As checagens ad hoc de `products.service.ts` viram `@Roles('ADMIN')` no controller.
- **Dado pessoal visto por staff por rota dedicada e auditada:** leitura de `GET /users` e `GET /support/tickets/admin` grava auditoria (sem termo de busca nem resultado). `SUPPORT` recebe e-mail mascarado (recomendação do `design.md`, sujeita à decisão do dono); `ADMIN` recebe completo.
- **DTO de saída por público:** `sanitizeUser` vira allowlist (`SelfUserDto`); respostas de staff usam DTO próprio por papel. Nenhuma resposta de rota de usuário traz campo de staff.
- **Papel só do banco:** nenhuma decisão de autorização lê `request.user.role`; teste de varredura de código e `AuthenticatedUser.role` marcado como informativo.
- **Contrato para a conta delegada (#190/#213/#214/#215):** o helper de público da rota (`getRouteAudience`) é a fonte que o guard `X-Acting-As` deve consultar; rota com `@Roles` nunca é delegável e a identidade efetiva nunca ganha papel de staff.
- **Frontend (pequeno, grupo próprio):** conferir a lista de telas contra rotas protegidas e ajustar só o que depender das mudanças acima (mascaramento de e-mail na busca do suporte; moderação de feedback pela rota nova). `RequireRole` continua sendo só UX.
- Fora de escopo: **não** criar novos papéis nem permissão por recurso (RBAC fino); a decisão sobre `ANALYST` fica no `design.md`. Nada de e-mail verificado, 2FA ou desativação (changes próprias, abaixo). Não altera o fluxo de login, TTL de sessão nem o formato do JWT. A UI do painel de admin (#111/#139) e a fila de suporte (#140) ficam como estão; esta change só fornece a base de papéis que elas usam. Não implementa a conta delegada.

## Relação com outras changes e issues (apontar, não duplicar)

- `enforce-account-deactivation`: toca o mesmo `UsersService.update` (transação de desativação) e cuida de `isActive`, sessões e chaves de API. Esta change roda **depois** dela e estende a mesma transação com as regras de papel e auditoria; não reimplementa revogação de sessão.
- `fix-cross-user-data-exposure`: já limita dado pessoal nos logs de publicação por papel (`admin/logs`). Esta change não toca `sales-posts` nem campanhas.
- `fix-oauth-account-takeover`: dono do vínculo OAuth e do e-mail verificado; aqui só se trava, com teste, que o OAuth nunca define papel.
- `add-specs-for-untested-modules` (`user-administration`): caracteriza o comportamento atual de `/users`, inclusive "listagem com e-mail". Se o dono escolher mascarar o e-mail para `SUPPORT`, aquele requisito ("seis campos, com e-mail") precisa ser ajustado na ordem de arquivamento; registrado em `design.md`.
- `split-auth-service`: move `sanitizeUser` para `auth/utils/`; esta change altera esse helper depois dele, ou rebaseia.
- Issues: #111 (admin), #77 (trilha de auditoria com IP), #140 (suporte); família da conta delegada #190, #213, #214, #215, que **depende desta base** (o guard `X-Acting-As` deve respeitar esta matriz).

## Capabilities

### New Capabilities
- `role-hierarchy-isolation`: matriz de papéis, regra de "toda rota declara seu público", regras e auditoria de mudança de papel, isolamento de dado por público e contrato com a conta delegada.

### Modified Capabilities
(nenhuma; `user-administration` e `account-deactivation` estão em changes ainda não arquivadas e não são alteradas aqui)

## Impact

- **Backend:** `auth/decorators/roles.decorator.ts`, novos `auth/decorators/self-service.decorator.ts`, `auth/permissions/role-matrix.ts` e `auth/permissions/route-audience.ts`, `auth/guards/roles.guard.ts`, `users/users.service.ts` + `dto/`, `users/users.controller.ts`, `support/support.controller.ts` e `support.service.ts`, `feedback/feedback.controller.ts` e `feedback.service.ts`, `products/products.controller.ts` e `products.service.ts`, `discord-bot/domain/automation-log-access.policy.ts`, `auth/auth.service.ts` (`sanitizeUser`), `auth/strategies/jwt.strategy.ts` (comentário/tipo), um decorator `@SelfService()` em todas as rotas de usuário dono (da ordem de 60 a 70 handlers, só metadado), e os specs correspondentes. Novo teste de varredura `auth/permissions/route-audience.spec.ts`.
- **Banco / migrations:** possível `AuditLog.details Json?` (nullable, só se a #77 ainda não o tiver criado; ver `design.md`). Nenhum backfill.
- **Env:** nenhuma variável.
- **Frontend:** só o grupo 5 das tarefas, se confirmado necessário.
- **Docs:** `docs/` não muda; a matriz vive no código e no `design.md`.
