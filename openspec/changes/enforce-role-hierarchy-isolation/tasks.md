# Tasks

Executores: `backend` nos grupos 0 a 4; `frontend` só no grupo 5 (pequeno, depois do backend); verificação final no grupo 6. Comandos de `yarn` rodam no Windows pelo PowerShell (ver `CLAUDE.md` da raiz). Testes ficam ao lado do código e são escritos **antes** do código que cobrem. Não editar migrations existentes; validar com `prisma migrate deploy`, nunca `migrate reset`.

## 0. Pré-condições (backend)

- [ ] 0.1 Confirmar a ordem do `proposal.md` com `openspec list`: depois de `enforce-account-deactivation` e `add-specs-for-untested-modules`; `split-auth-service` antes do grupo 4.3 ou rebasear. Verificar com `openspec list` e anotar o estado de cada uma
- [ ] 0.2 Linha de base verde. Verificar com `yarn --cwd packages/backend test --testPathPattern="auth|users|support|feedback|products|discord-bot"` e anotar o total
- [ ] 0.3 Verificar se a issue #77 já criou campo estruturado em `AuditLog` (`grep -n "model AuditLog" -A12 packages/backend/prisma/schema.prisma`); se não, seguir a Decisão B do `design.md` (coluna `details Json?`). Verificar com o resultado do `grep` registrado na PR
- [ ] 0.4 Registrar as respostas do dono às 4 decisões do `design.md` (ANALYST, SUPPORT mascarado ou completo, ADMIN em nome de usuário, último ADMIN); sem resposta, seguir as recomendações. Verificar com um comentário na issue com as 4 respostas ou "seguindo as recomendações"

## 1. Testes que reproduzem as lacunas (backend; escrever antes do código; devem falhar agora)

- [ ] 1.1 Novo `auth/permissions/route-audience.spec.ts`: percorre os `*.controller.ts` (via `glob` + `require`, lendo `PATH_METADATA`, `ROLES_KEY`, `IS_PUBLIC_KEY`, `SELF_SERVICE_KEY` e `GUARDS_METADATA`), falha para handler sem declaração, declaração conflitante e `@Roles` sem `RolesGuard`; testes de `getRouteAudience` (staff, self-service, public, erro sem declaração). Verificar com `yarn --cwd packages/backend test --testPathPattern=route-audience` e confirmar que falha (hoje a lista de handlers sem declaração não está vazia e `@SelfService` não existe)
- [ ] 1.2 Novo `auth/permissions/role-matrix.spec.ts`: para cada rota com `@Roles`, `RolesGuard` real com os 4 papéis (papel vindo do `prisma.user.findUnique` mockado); lista da rota igual à da capacidade na matriz; bot e REST derivam da mesma constante; varredura que não encontra `request.user.role`, `req.user.role` nem `payload.role` fora do `JwtStrategy`/`AuthenticatedUser`. Verificar com `yarn --cwd packages/backend test --testPathPattern=role-matrix` e confirmar a falha
- [ ] 1.3 Em `users/users.service.spec.ts` (criado por `enforce-account-deactivation`; estender): não-admin recusado, auto-alteração 403, função pura de hierarquia (posto maior recusado), último `ADMIN` ativo 409 (rebaixar e desativar), corrida entre dois admins (contagem na mesma transação), papel inexistente 400 no DTO, auditoria com `ip`, `userAgent`, valor anterior e novo na mesma transação, falha da auditoria desfaz a mudança, `USER_ROLE_CHANGE_DENIED` nas recusas. Verificar com `yarn --cwd packages/backend test --testPathPattern=users.service` e confirmar a falha dos casos novos
- [ ] 1.4 Em `users/users.controller.spec.ts`, `support/support.controller.spec.ts` (novo) e `support.service.spec.ts`: `SUPPORT` recebe e-mail mascarado, `ADMIN` completo, auditoria `STAFF_USER_DATA_VIEWED` com IP e sem termo de busca, busca por e-mail só com endereço inteiro para `SUPPORT`, resposta de chamado envia e-mail ao endereço completo sem devolvê-lo. Verificar com `yarn --cwd packages/backend test --testPathPattern="users|support"` e confirmar a falha
- [ ] 1.5 Em `feedback/feedback.service.spec.ts` e `feedback.controller.spec.ts`: `DELETE /feedback/:id` por `ADMIN` de feedback alheio responde 404; `DELETE /feedback/admin/:id` só `ADMIN`, grava `FEEDBACK_MODERATED_REMOVED` com IP. Verificar com `yarn --cwd packages/backend test --testPathPattern=feedback` e confirmar a falha
- [ ] 1.6 Em `auth/auth.service.spec.ts`: `sanitizeUser` com allowlist (campo fictício não vaza; sem `password`, `twoFactorSecret`, `twoFactorBackupCodes`); `register` e `oauthLogin` criam `role: 'USER'`; DTOs `RegisterDto` e `UpdateProfileDto` com `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })` rejeitam `role` e `isActive`. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth.service` e confirmar a falha só da allowlist (os demais já passam e ficam como trava de regressão)

## 2. Matriz, declaração de público e checagens centralizadas (backend)

- [ ] 2.1 Criar `auth/permissions/role-matrix.ts` (papéis, posto, capacidades) e tipar `@Roles(...roles: Role[])`; `RolesGuard` lê o papel e a lista da matriz. Verificar com `yarn --cwd packages/backend type-check && yarn --cwd packages/backend test --testPathPattern="role-matrix|roles.guard"`
- [ ] 2.2 Criar `auth/decorators/self-service.decorator.ts` (`SELF_SERVICE_KEY`) e `auth/permissions/route-audience.ts` (`getRouteAudience`). Verificar com `yarn --cwd packages/backend test --testPathPattern=route-audience` (só os testes do helper passam ainda)
- [ ] 2.3 Marcar cada handler hoje sem declaração com `@SelfService()` (na classe quando todos os handlers do controller são de usuário dono), conferindo em cada um que a consulta filtra por `request.user.userId`; qualquer handler que não filtre vira achado e vai para a PR, não é marcado às cegas. Verificar com `yarn --cwd packages/backend test --testPathPattern=route-audience` totalmente verde
- [ ] 2.4 `products.controller.ts`: `@Roles('ADMIN')` com `RolesGuard` em `POST /products`, `PUT /products/:id`, `DELETE /products/:id`; remover `assertAdmin` de `products.service.ts` (linhas 41, 207, 224, 343) sem mudar a resposta para o admin e confirmando 403 para os demais papéis. Verificar com `yarn --cwd packages/backend test --testPathPattern=products`
- [ ] 2.5 `discord-bot/domain/automation-log-access.policy.ts` passa a usar a constante da matriz. Verificar com `yarn --cwd packages/backend test --testPathPattern="discord-bot|role-matrix"`
- [ ] 2.6 `jwt.strategy.ts` e `AuthenticatedUser`: comentar `role` como informativo (não decide acesso); nenhuma lógica nova. Verificar com `yarn --cwd packages/backend test --testPathPattern=role-matrix` (varredura do 1.2 verde)

## 3. Regras de mudança de papel e auditoria (backend)

- [ ] 3.1 Se a 0.3 mostrou que falta o campo: adicionar `AuditLog.details Json?` em `schema.prisma`, `yarn --cwd packages/backend prisma:generate` e migration nova aditiva (sem editar as existentes). Verificar com `yarn --cwd packages/backend prisma migrate deploy` num banco local descartável e `type-check`
- [ ] 3.2 `UsersService.update`: uma `$transaction` serializável com leitura do autor e do alvo, função pura de hierarquia, contagem de `ADMIN` ativos, escrita do alvo, `session.deleteMany` e auditoria com IP, user agent, valor anterior e novo; recusas gravam `USER_ROLE_CHANGE_DENIED` fora da transação que falhou. Estender (não duplicar) a transação de desativação de `enforce-account-deactivation`. Verificar com `yarn --cwd packages/backend test --testPathPattern=users`
- [ ] 3.3 `UsersController.update` recebe `@Ip()` e `User-Agent` (mesmo padrão de `auth.controller.ts`, ver `fix-client-ip-trust-proxy`) e os repassa ao service. Verificar com `yarn --cwd packages/backend test --testPathPattern=users.controller`
- [ ] 3.4 Teste de integração do 1.3 "corrida entre dois administradores" contra o Postgres real, se o ambiente de teste do repositório suportar; se não, registrar "a confirmar" na PR e deixar o teste marcado como `describe.skip` com o motivo. Verificar com `yarn --cwd packages/backend test --testPathPattern=users.service` e o resultado anotado

## 4. Isolamento de dado por público (backend)

- [ ] 4.1 `feedback.controller.ts` e `feedback.service.ts`: remover o bypass de `ADMIN` da rota do dono; criar `DELETE /feedback/admin/:id` com `@Roles('ADMIN')`, auditoria `FEEDBACK_MODERATED_REMOVED` com IP. Verificar com `yarn --cwd packages/backend test --testPathPattern=feedback`
- [ ] 4.2 `users` e `support`: DTO de staff por papel (`SUPPORT` e-mail mascarado, `ADMIN` completo), busca por e-mail só com endereço inteiro para `SUPPORT`, auditoria `STAFF_USER_DATA_VIEWED` (sem termo e sem resultado) com IP. Um helper `maskEmail` com teste. Verificar com `yarn --cwd packages/backend test --testPathPattern="users|support|mask-email"`
- [ ] 4.3 `AuthService.sanitizeUser` (ou o helper em `auth/utils/` se `split-auth-service` já o moveu) vira allowlist `SelfUserDto`; antes de tirar qualquer campo, `grep` no frontend para ver se a UI o usa. Verificar com `yarn --cwd packages/backend test --testPathPattern=auth` e `yarn --cwd packages/frontend type-check`
- [ ] 4.4 Type-check, lint sem reescrever e suíte completa do backend. Verificar com `yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check && yarn --cwd packages/backend test`

## 5. Frontend (pequeno, só se confirmado; agente `frontend`)

Tabela de telas a confirmar e preencher na PR (rota de backend e papel exigido):

| Tela | Rota de backend de que depende | Papel |
|---|---|---|
| `/admin/users` (`UsersList`) | `GET /users`, `PATCH /users/:id` (a confirmar o arquivo) | ADMIN |
| `/admin/products` (`ProductsList`) | `PATCH /products/:id/approve|reject|archive`, `PUT`, `DELETE` (a confirmar) | ADMIN |
| `/admin/bots` | `GET /automation/connections/admin`, `GET /automation/posts/admin/logs` | ADMIN (logs também ANALYST) |
| `/admin/support`, `/staff/support` | `GET`/`PATCH /support/tickets/admin*` | ADMIN, SUPPORT |
| `/staff/support` (`StaffUserSearch`) | `GET /users` | ADMIN, SUPPORT |
| `/staff/analytics` | `GET /automation/posts/admin/logs`, `GET /analytics/dashboard` (a confirmar o de `ReportsPage`) | ADMIN, ANALYST |
| aviso de termos (`TermsAdminNotice`) | `POST /legal/terms/notify` | ADMIN |

- [ ] 5.1 Confirmar a tabela lendo `UsersList`, `ProductsList` e `ReportsPage`; qualquer tela que dependa só de `RequireRole` vira achado. Verificar com a tabela completa na PR, sem linha "a confirmar"
- [ ] 5.2 `StaffUserSearch`: mostrar o e-mail como a API devolve (mascarado para `SUPPORT`) e orientar que a busca por e-mail pede o endereço inteiro. Verificar com `yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend lint` e abrir `/staff/support` como `SUPPORT`
- [ ] 5.3 `feedback-list.tsx`: chamar `DELETE /feedback/admin/:id` quando o usuário é `ADMIN` e o feedback é de outra pessoa; manter `DELETE /feedback/:id` para o dono. Pular a tarefa se a UI não oferece apagar feedback alheio ao admin (registrar na PR). Verificar com `yarn --cwd packages/frontend type-check`
- [ ] 5.4 Conferir que `RequireRole` e `STAFF_NAVIGATION` continuam só como UX e que nenhuma lista de papéis nova foi duplicada. Verificar com `git diff` sem lista literal de papéis nova no frontend

## 6. Verificação final

- [ ] 6.1 Contra o backend rodando (`yarn dev:backend`, Postgres e Redis em `127.0.0.1`), com um `USER`, um `SUPPORT`, um `ANALYST` e dois `ADMIN` de teste (sem registrar senhas no relatório): cada papel chama `GET /users`, `GET /support/tickets/admin`, `GET /analytics/dashboard`, `GET /automation/connections/admin` e `PATCH /users/:id`, conferindo 200/403 conforme a matriz; `POST /auth/register` com `role` responde 400; um `ADMIN` rebaixa o outro e o segundo fica como último, e a tentativa de rebaixá-lo responde 409; o `AuditLog` mostra IP e valores. Verificar com `curl -i` registrando só status e códigos de erro
- [ ] 6.2 Executar a skill `security-review` sobre o diff. Verificar com o relatório sem achado aberto em papel, auditoria e saída por público; qualquer achado volta para o grupo correspondente

## Workflow follow-up

- `qa` repete 6.1 pelo navegador (cada papel abre `/admin` e `/staff`, tenta as rotas direto no console) e confere o e-mail mascarado para `SUPPORT`.
- Análise do `devops`: sem variável nova nem mudança de pipeline; apenas uma migration aditiva possível (3.1), validada com `prisma migrate deploy`.
- Arquivar esta change depois da revisão; avisar #190/#213/#214/#215 que `getRouteAudience` e a matriz estão disponíveis, e ajustar o requisito de e-mail de `user-administration` se a decisão 2 for a recomendada.
