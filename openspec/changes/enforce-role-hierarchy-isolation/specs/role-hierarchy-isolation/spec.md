## ADDED Requirements

### Requirement: Os papéis e suas capacidades vêm de uma matriz única e tipada
O sistema SHALL declarar em `auth/permissions/role-matrix.ts` os papéis de `Role`, o posto de cada um e os papéis de cada capacidade de staff, sem herança implícita (`ADMIN` explícito em cada lista). `@Roles(...)` SHALL aceitar só valores de `Role`, e o `RolesGuard` e o bot do Discord SHALL ler a mesma constante.

#### Scenario: Texto livre em @Roles não compila
- **WHEN** um controller usa `@Roles('ADMn')`
- **THEN** `yarn --cwd packages/backend type-check` falha no tipo do argumento

#### Scenario: Conteúdo inicial da matriz
- **WHEN** o teste lê `role-matrix.ts`
- **THEN** as capacidades são exatamente as que as rotas já têm hoje (sim = papel na lista):

  | Capacidade | USER | SUPPORT | ANALYST | ADMIN |
  |---|---|---|---|---|
  | Rotas de self-service sobre o próprio `userId` | sim | sim | sim | sim |
  | Listar usuários (`GET /users`) | não | sim | não | sim |
  | Ver e responder chamados de todos (`/support/tickets/admin*`) | não | sim | não | sim |
  | Painel de métricas (`GET /analytics/dashboard`) e logs de publicação (`GET /automation/posts/admin/logs`, comando `/logs` do bot) | não | não | sim | sim |
  | Alterar papel ou ativação de outra conta (`PATCH /users/:id`) | não | não | não | sim |
  | Categorias, moderação e criação/edição/remoção de produto, status/incidentes, aviso de termos, conexões de todos (`automation/connections/admin`) | não | não | não | sim |

#### Scenario: A matriz documentada bate com as rotas
- **WHEN** o teste da matriz lê os metadados `ROLES_KEY` de todos os controllers
- **THEN** a lista de papéis de cada rota com `@Roles` é igual à lista da capacidade correspondente em `role-matrix.ts`, e nenhuma rota exige papel que a matriz não mencione

#### Scenario: Papel fora da lista leva 403, papel dentro passa
- **WHEN** o teste percorre cada rota com `@Roles` e executa o `RolesGuard` real, com o papel vindo do banco, para cada um dos quatro papéis
- **THEN** os papéis fora da lista recebem `ForbiddenException` e os da lista passam; `SUPPORT` e `ANALYST` nunca alcançam rota de `ADMIN`, e `SUPPORT` nunca alcança o painel de métricas

#### Scenario: Bot e REST usam a mesma lista
- **WHEN** a política `canReadAutomationLogsViaBot` e o `@Roles` de `GET /automation/posts/admin/logs` são comparados
- **THEN** ambos derivam da mesma constante da matriz, sem lista literal duplicada

### Requirement: Toda rota declara o seu público e a ausência de declaração falha na build
Todo handler SHALL declarar exatamente um público, no método ou na classe: `@Public()` (inclui rota com chave de API), `@SelfService()` (usuário autenticado, só no próprio `userId` do token) ou `@Roles(...)`. Um teste SHALL percorrer todos os `*.controller.ts` e falhar para handler sem declaração, conflitante ou com `@Roles` sem `RolesGuard` aplicado.

#### Scenario: Rota nova sem declaração derruba o teste
- **WHEN** um desenvolvedor adiciona `@Get('stats-admin')` em um controller sem `@Public`, `@SelfService` nem `@Roles`
- **THEN** o teste de varredura falha e a mensagem cita controller, método e verbo

#### Scenario: @Roles sem RolesGuard
- **WHEN** um handler tem `@Roles('ADMIN')` mas nem ele nem a classe têm `@UseGuards(RolesGuard)`
- **THEN** o teste de varredura falha, porque a rota ficaria aberta a qualquer usuário logado

#### Scenario: Declaração conflitante
- **WHEN** um handler tem `@Public()` e `@Roles('ADMIN')` ao mesmo tempo
- **THEN** o teste de varredura falha

#### Scenario: Rotas atuais classificadas
- **WHEN** o teste roda sobre o código depois da change
- **THEN** passa, e cada handler hoje sem declaração (por exemplo `GET`/`POST /support/tickets`, `activity`, `campaigns`, `api-keys`, `payments`) está marcado `@SelfService()` e filtra seus dados por `userId` do token na consulta

#### Scenario: Self-service nunca aceita userId do cliente
- **WHEN** um handler `@SelfService()` recebe `userId` no corpo, na query ou no caminho para escolher de quem são os dados
- **THEN** o handler o ignora ou rejeita; a consulta usa `request.user.userId`, e um recurso de outro dono responde 404

### Requirement: O papel nunca vem do cliente nem do token
O papel de uma conta SHALL ser definido somente pelo servidor: contas criadas por cadastro ou por login social nascem `USER`, e nenhuma rota de usuário (cadastro, perfil, OAuth, vínculo de bot) SHALL aceitar `role`. Toda decisão de autorização SHALL ler o papel do banco; a claim `role` do JWT e `request.user.role` SHALL NOT ser usados para decidir acesso.

#### Scenario: Cadastro com role no corpo
- **WHEN** `POST /auth/register` recebe `{ name, email, password, role: "ADMIN" }`
- **THEN** a validação responde 400 (`forbidNonWhitelisted`) e nenhum usuário é criado

#### Scenario: Atualização de perfil com role
- **WHEN** `PUT /auth/profile` recebe `role` ou `isActive` no corpo
- **THEN** responde 400 e o papel do usuário não muda

#### Scenario: Conta nova por login social
- **WHEN** `oauthLogin` cria um usuário a partir de Google, Microsoft ou Meta
- **THEN** o usuário é criado com `role: 'USER'`, qualquer que seja o dado do provedor

#### Scenario: Token velho não preserva papel
- **WHEN** um `ADMIN` é rebaixado para `USER` e faz uma requisição com o token emitido quando era `ADMIN`, antes de a sessão ser apagada
- **THEN** a rota `@Roles('ADMIN')` responde 403, porque o `RolesGuard` lê o papel atual no banco

#### Scenario: Nenhum código decide por request.user.role
- **WHEN** um teste de varredura procura `request.user.role`, `req.user.role` e `payload.role` em `src/**/*.ts` fora de `*.spec.ts`
- **THEN** só aparecem o `JwtStrategy`/`AuthenticatedUser` (campo informativo, repasse da claim); nenhum `if`, guard ou service decide acesso por eles (um `user.role` lido do banco por `findUnique`, como no bot do Discord, é permitido)

#### Scenario: Checagens ad hoc de papel removidas
- **WHEN** se procura `role !== 'ADMIN'` e `role === 'ADMIN'` em services
- **THEN** não há ocorrência em `products.service.ts` nem em `feedback.service.ts`; a regra está em `@Roles('ADMIN')` no controller ou numa rota dedicada

### Requirement: Mudar o papel de alguém obedece a hierarquia
`PATCH /users/:id` SHALL aceitar mudança de `role` só de `ADMIN`, recusar com 403 papel de posto maior que o do autor e mudança do próprio papel, e recusar com 409 deixar a plataforma sem `ADMIN` ativo. A contagem e a escrita SHALL ocorrer na mesma transação. O posto vem de `role-matrix.ts` (`ADMIN` > `SUPPORT` e `ANALYST` > `USER`).

#### Scenario: Não-admin tenta mudar papel
- **WHEN** um `SUPPORT` chama `PATCH /users/:id` com `{ role: "ADMIN" }`
- **THEN** responde 403 e nenhuma escrita acontece

#### Scenario: Auto-promoção ou auto-rebaixamento
- **WHEN** o `ADMIN` `A` chama `PATCH /users/A` com qualquer `role`
- **THEN** responde 403 e nada é lido nem escrito além da checagem

#### Scenario: Atribuir papel acima do próprio
- **WHEN** a função de decisão de hierarquia recebe um autor de posto menor que o `role` pedido (teste unitário da função pura, já que só `ADMIN` chega ao serviço hoje)
- **THEN** a função de decisão recusa com 403, e o `UsersService` não grava

#### Scenario: Último administrador ativo
- **WHEN** o alvo é o único `ADMIN` ativo (os demais administradores estão inativos) e a requisição pede rebaixá-lo ou desativá-lo
- **THEN** responde 409 com mensagem genérica de regra, sem expor dados do alvo, e o papel e `isActive` do alvo continuam como estavam

#### Scenario: Corrida entre dois administradores
- **WHEN** dois `ADMIN` ativos, `A` e `B`, rebaixam um ao outro em requisições simultâneas
- **THEN** no máximo uma mudança é efetivada; ao final existe pelo menos um `ADMIN` ativo (teste com transação serializável ou contagem dentro da transação simulada, mais um teste de integração contra o Postgres real, a confirmar se a suíte permite)

#### Scenario: Papel inexistente
- **WHEN** `role` vem fora do enum
- **THEN** a validação responde 400

#### Scenario: Mudança válida de papel
- **WHEN** um `ADMIN` rebaixa outro `ADMIN` e sobra ao menos um `ADMIN` ativo
- **THEN** o papel muda, as sessões do alvo são apagadas e a mudança é auditada

### Requirement: Mudança de papel e de ativação é auditada com IP e valores
Toda mudança de `role` ou `isActive` SHALL gravar, na mesma transação, auditoria (`USER_ROLE_CHANGED`, `USER_ACTIVATED` ou `USER_DEACTIVATED`) com autor, alvo, IP, user agent, valor anterior e novo. Tentativa recusada pela hierarquia SHALL gravar `USER_ROLE_CHANGE_DENIED` com autor, alvo, IP e motivo. O IP é o mesmo que `fix-client-ip-trust-proxy` entrega ao restante da auditoria.

#### Scenario: Auditoria completa
- **WHEN** um `ADMIN` muda o papel de `USER` para `SUPPORT` em outra conta
- **THEN** o `AuditLog` ganha `USER_ROLE_CHANGED` com `userId` do admin, `entityId` do alvo, `ip` e `userAgent` preenchidos e `USER` -> `SUPPORT` registrados

#### Scenario: Falha na gravação desfaz a mudança
- **WHEN** a gravação do registro de auditoria falha dentro da transação
- **THEN** o papel do alvo não muda e as sessões dele não são apagadas

#### Scenario: Tentativa negada é registrada
- **WHEN** a regra do último administrador recusa uma mudança
- **THEN** existe um `USER_ROLE_CHANGE_DENIED` com o IP e o motivo, e nenhum campo do alvo foi alterado

### Requirement: Staff não herda bypass de ownership nas rotas de usuário
Uma rota de usuário (`@SelfService()`) SHALL aplicar a mesma regra de dono a todos os papéis, inclusive `ADMIN`. O que o staff precisa fazer sobre dados de outros SHALL ficar em rota dedicada com `@Roles(...)` e auditoria (autor, alvo, IP). `DELETE /feedback/:id` SHALL remover só feedback do próprio autor; a moderação pelo `ADMIN` SHALL usar `DELETE /feedback/admin/:id`, que grava `FEEDBACK_MODERATED_REMOVED`.

#### Scenario: Admin na rota do dono
- **WHEN** um `ADMIN` chama `DELETE /feedback/:id` de um feedback de outra pessoa
- **THEN** responde 404 (como para qualquer não-dono) e nada é removido

#### Scenario: Moderação pela rota própria
- **WHEN** um `ADMIN` chama `DELETE /feedback/admin/:id`
- **THEN** o feedback é removido e `FEEDBACK_MODERATED_REMOVED` é gravado com o IP

#### Scenario: Outros papéis na moderação
- **WHEN** `USER`, `SUPPORT` ou `ANALYST` chama `DELETE /feedback/admin/:id`
- **THEN** responde 403

### Requirement: Dado pessoal visto por staff passa por rota dedicada, auditada e mínima
`GET /users` e `GET /support/tickets/admin` SHALL gravar uma auditoria de leitura (`STAFF_USER_DATA_VIEWED` com papel e autor, rota e IP, sem termo de busca e sem o resultado). `SUPPORT` SHALL receber o e-mail mascarado (`a***@d***.com`) nessas respostas e `ADMIN` o e-mail completo; nenhuma delas SHALL conter campo fora do DTO do público. Esta mascaragem é a recomendação do `design.md` e muda se o dono decidir outra coisa (decisão 2).

#### Scenario: SUPPORT lista usuários
- **WHEN** um `SUPPORT` chama `GET /users`
- **THEN** cada item tem `id`, `name`, e-mail mascarado, `role`, `isActive` e `createdAt`, e uma auditoria `STAFF_USER_DATA_VIEWED` é gravada com o IP

#### Scenario: SUPPORT busca por e-mail
- **WHEN** um `SUPPORT` chama `GET /users?search=ana` (trecho parcial) e depois `?search=ana@exemplo.com` (endereço inteiro)
- **THEN** a busca parcial casa só por nome; a busca por endereço inteiro casa o e-mail, devolve o item com e-mail mascarado e ambas gravam a auditoria de leitura

#### Scenario: ADMIN lista usuários
- **WHEN** um `ADMIN` chama `GET /users`
- **THEN** o e-mail vem completo e a auditoria é gravada

#### Scenario: Chamados para o suporte
- **WHEN** um `SUPPORT` chama `GET /support/tickets/admin`
- **THEN** o dono de cada chamado aparece com `id`, `name` e e-mail mascarado, e uma auditoria de leitura é gravada

#### Scenario: Resposta ao chamado continua enviando o e-mail ao usuário
- **WHEN** um `SUPPORT` responde um chamado
- **THEN** o e-mail de resposta sai para o endereço completo do dono (lido no servidor), e o `SUPPORT` não recebe esse endereço na resposta HTTP

#### Scenario: USER não vê campo de staff
- **WHEN** um `USER` chama `GET /support/tickets` ou `GET /auth/me`
- **THEN** a resposta não contém `role`, e-mail ou nome de terceiros, nem qualquer campo exclusivo dos DTOs de staff (`user` do chamado, `isActive` de outras contas)

### Requirement: Saída por público, nunca a entidade crua
As respostas SHALL ser montadas por DTO ou `select` de allowlist por público (`SelfUserDto` para o dono, DTO de staff por papel). `AuthService.sanitizeUser` SHALL deixar de usar denylist: login, registro, OAuth e `GET /auth/me` devolvem só os campos da allowlist do dono, sem `password`, `twoFactorSecret`, `twoFactorBackupCodes`, `telegramChatId` nem `discordUserId`, a menos que a tela do próprio usuário precise (a confirmar no frontend; um campo só entra na allowlist se houver uso comprovado).

#### Scenario: Coluna nova não vaza
- **WHEN** o teste adiciona um campo fictício à entidade passada ao `sanitizeUser`
- **THEN** o campo não aparece na resposta, porque só a allowlist é copiada

#### Scenario: Campos sensíveis ausentes
- **WHEN** `GET /auth/me`, login, registro e OAuth respondem
- **THEN** nenhum contém `password`, `twoFactorSecret` ou código de recuperação

#### Scenario: A tela do usuário continua funcionando
- **WHEN** o frontend consome a resposta de `/auth/me`
- **THEN** `yarn --cwd packages/frontend type-check` passa e nenhum campo usado pela UI saiu da allowlist

### Requirement: A matriz é o contrato da conta delegada
O sistema SHALL expor `getRouteAudience(handler, controllerClass)` em `auth/permissions/route-audience.ts`, devolvendo `public`, `self-service` ou `{ roles }` pelos metadados das rotas. O guard `X-Acting-As` (#190/#214) SHALL consultá-la: rota `{ roles }` nunca é delegável e a identidade efetiva nunca herda papel de staff. Esta change só entrega a função e seu teste, não a delegação.

#### Scenario: Audiência de rota de staff
- **WHEN** `getRouteAudience` recebe o handler de `PATCH /users/:id`
- **THEN** devolve `{ roles: ['ADMIN'] }`

#### Scenario: Audiência de rota de self-service e pública
- **WHEN** recebe o handler de `GET /campaigns` e o de `GET /categories`
- **THEN** devolve `self-service` e `public`, respectivamente

#### Scenario: Rota sem declaração
- **WHEN** recebe um handler sem declaração
- **THEN** lança erro (nunca assume um público), o mesmo erro que o teste de varredura reporta

### Requirement: Esconder tela no frontend é apenas UX
Cada tela de `app/admin/**` e `app/staff/**` SHALL depender de rota de backend protegida pela matriz. `RequireRole` e `STAFF_NAVIGATION` SHALL continuar como filtros de UX, não como controle de acesso. A UI não SHALL duplicar a matriz de papéis além dessa lista de navegação.

#### Scenario: USER chama a rota de staff direto
- **WHEN** um `USER` autenticado chama com `curl` (fora da UI) `GET /users`, `GET /support/tickets/admin`, `GET /analytics/dashboard`, `GET /automation/connections/admin` e `PATCH /users/:id`
- **THEN** todas respondem 403 e nenhum dado de outro usuário é devolvido

#### Scenario: Tela de staff para papel errado
- **WHEN** um `SUPPORT` abre `/staff/analytics` e `/admin/users`
- **THEN** a UI mostra "sem permissão" e, se alguma chamada partir da tela, o backend responde 403 sem dado

#### Scenario: Mapeamento tela para rota
- **WHEN** se lê a tabela de telas de staff do `tasks.md`
- **THEN** cada tela lista a rota de backend de que depende e o papel exigido, e nenhuma depende só de `RequireRole`
