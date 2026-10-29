## ADDED Requirements

### Requirement: Catálogo de permissões com fonte única e formato fixo
O sistema SHALL manter um catálogo de permissões versionado no repositório como única fonte de verdade, no formato `recurso:ação` (regex `^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$`), com `code` estável e único, `scope` (`PLATFORM` ou `ACCOUNT`), `description` e `ownerOnly` (padrão `false`).

#### Scenario: Código fora do formato é recusado
- **WHEN** o teste de validação do catálogo recebe uma entrada com `code` `Users:Read`, `users` ou `users:read:all`
- **THEN** a validação falha e nomeia a entrada inválida

#### Scenario: Código duplicado é recusado
- **WHEN** o catálogo contém duas entradas com o mesmo `code`
- **THEN** a validação falha e nomeia o `code` duplicado

#### Scenario: Decorator cita código que não existe no catálogo
- **WHEN** um controller usa `@RequirePermission('inexistente:ler')` e o teste que percorre as rotas roda
- **THEN** o teste falha nomeando a rota e o código; o build não passa

### Requirement: Catálogo materializado em tabelas por sincronização idempotente
O sistema SHALL materializar o catálogo nas tabelas `Permission`, `AccessRole` e `AccessRolePermission` por uma sincronização idempotente; as tabelas SHALL ser apenas o modelo de leitura em tempo de execução.

#### Scenario: Sincronização é idempotente
- **WHEN** a sincronização roda duas vezes seguidas sobre o mesmo catálogo
- **THEN** a segunda execução não cria, altera nem remove linha (as contagens das três tabelas são iguais antes e depois) e `code` e `id` das linhas existentes não mudam

#### Scenario: Permissão ownerOnly não entra em papel que não é do dono
- **WHEN** a sincronização recebe um papel que não é o do dono da conta contendo uma permissão com `ownerOnly: true`
- **THEN** a sincronização falha sem gravar nada

### Requirement: Papéis são conjuntos de permissões, com papéis do sistema fixos
O sistema SHALL representar cada papel como um conjunto de permissões do catálogo. Os papéis `USER`, `SUPPORT`, `ADMIN` e `ANALYST` SHALL existir com `code` estável e `isSystem = true`, cujas permissões `PLATFORM` são exatamente as capacidades que `auth/permissions/role-matrix.ts` (de `enforce-role-hierarchy-isolation`, #221) já concede a cada papel; esta change não redefine a matriz, só a representa como permissões. Papéis customizados por conta NÃO existem neste corte.

#### Scenario: Papéis do sistema são iguais à matriz de role-matrix.ts
- **WHEN** o teste compara, para cada permissão `PLATFORM`, os papéis que a contêm com os papéis da capacidade correspondente em `role-matrix.ts` (mapa capacidade -> permissões explícito no teste)
- **THEN** os conjuntos são idênticos, em particular: `ADMIN` contém todas as permissões `PLATFORM`; `SUPPORT` contém, entre as `PLATFORM`, só `users:read`, `support-tickets:read` e `support-tickets:update`; `ANALYST` contém, entre as `PLATFORM`, só `platform-analytics:read` e `automation-logs:read`; `USER` não contém nenhuma `PLATFORM`

#### Scenario: ANALYST nunca tem permissão de escrita
- **WHEN** o catálogo é carregado
- **THEN** `ANALYST` não contém nenhuma permissão `PLATFORM` de escrita (`update`, `write`, `moderate`, `manage`, `notify`, `delete-any`) nem `users:read`, `support-tickets:read` ou `support-tickets:update`

#### Scenario: Todo papel contém as permissões de conta
- **WHEN** o catálogo é carregado
- **THEN** `USER`, `SUPPORT`, `ADMIN` e `ANALYST` contêm todas as permissões `ACCOUNT`, porque todo usuário é dono da própria conta

#### Scenario: Papel do sistema não é editável por API
- **WHEN** qualquer requisição tenta alterar as permissões de um papel com `isSystem = true`
- **THEN** a operação não existe nas rotas (404) e o conteúdo do papel só muda por mudança no catálogo e nova sincronização

### Requirement: Decisão de acesso num único serviço
O sistema SHALL decidir acesso por um único serviço `can(actor, permission, resource?)`, usado pelo guard de `@RequirePermission(...)` e por qualquer service que hoje compare papel. O papel do ator SHALL ser resolvido pela regra de `enforce-role-hierarchy-isolation` (papel lido do banco, nunca da claim do JWT); o cache deste IAM só guarda esse valor lido do banco.

#### Scenario: Papel com a permissão acessa
- **WHEN** um ator `SUPPORT` ativo chama uma rota com `@RequirePermission('users:read')`
- **THEN** a requisição é atendida

#### Scenario: Papel sem a permissão é negado
- **WHEN** um ator `SUPPORT` chama uma rota com `@RequirePermission('users:update')`
- **THEN** a resposta é 403 e o handler não executa

#### Scenario: Nenhuma comparação de papel fora do serviço
- **WHEN** o teste de varredura procura em `packages/backend/src` (exceto catálogo, `role-matrix.ts` até a fase contract e specs) os literais `'ADMIN'`, `'SUPPORT'` e `'ANALYST'` em decisões de acesso, após o corte das rotas e da política do bot
- **THEN** não encontra nenhuma ocorrência

### Requirement: A decisão nega por padrão sem vazar informação
`can` SHALL negar quando a permissão não existe no catálogo, o ator não tem papel resolvido, o ator está inativo ou o ator não tem a permissão. A negação HTTP SHALL ser 403 com mensagem genérica que não cita permissão, papel nem existência de recurso.

#### Scenario: Permissão desconhecida nega
- **WHEN** `can(actor, 'nao-existe:ler')` é chamado para qualquer ator, inclusive `ADMIN`
- **THEN** retorna negação e registra a ocorrência no log de aplicação

#### Scenario: Ator inativo ou sem papel nega
- **WHEN** `can` é chamado para um ator com `isActive = false` ou sem `accessRoleId` resolvido
- **THEN** retorna negação para qualquer permissão

#### Scenario: Mensagem de negação é genérica
- **WHEN** um `USER` chama uma rota `@RequirePermission('users:update')`
- **THEN** o corpo do 403 não contém o código da permissão nem o nome de nenhum papel

### Requirement: A decisão combina permissão e escopo da conta
`can` SHALL conceder permissão de escopo `ACCOUNT` somente quando o ator tem a permissão E o recurso informado pertence à conta efetiva do ator (`resource.ownerId === actor.accountId`, que sem delegação é o próprio `userId`). Permissão de escopo `PLATFORM` SHALL ser concedida só a papel de plataforma e não depende de posse. Nenhuma permissão cruza contas.

#### Scenario: Permissão de conta sobre recurso de outra conta nega
- **WHEN** um ator `USER` com a permissão `ACCOUNT` `affiliate-links:read` consulta `can(actor, 'affiliate-links:read', { ownerId: <outra conta> })`
- **THEN** retorna negação, mesmo tendo a permissão

#### Scenario: Permissão de conta sobre recurso próprio concede
- **WHEN** o mesmo ator consulta `can(actor, 'affiliate-links:read', { ownerId: <própria conta> })`
- **THEN** retorna permissão

#### Scenario: Papel sem a permissão nega mesmo sendo dono do recurso
- **WHEN** um ator cujo papel não contém `affiliate-links:read` consulta o recurso da própria conta
- **THEN** retorna negação

#### Scenario: Permissão de plataforma não é obtida pela posse
- **WHEN** um ator `USER` consulta `can(actor, 'users:update', { ownerId: <própria conta> })`
- **THEN** retorna negação

### Requirement: A permissão não substitui a posse nos services
Os services SHALL manter `where: { userId }` (ou o `accountId` efetivo) em consultas e escritas de recurso de conta, mesmo depois de `can` conceder; a camada HTTP SHALL continuar respondendo recurso de outro dono como inexistente (404), conforme `owned-resource-writes`.

#### Scenario: Recurso de outro dono responde 404
- **WHEN** um `USER` chama uma rota de escrita sobre recurso de outra conta
- **THEN** a resposta é a mesma de recurso inexistente (404) e nenhum dado muda

#### Scenario: Admin com permissão de plataforma não ganha posse
- **WHEN** um `ADMIN` chama uma rota de escrita de conta (permissão `ACCOUNT`) sobre recurso de outro usuário
- **THEN** a resposta é 404 e nenhum dado muda

#### Scenario: Conta efetiva de papel de staff é sempre a própria
- **WHEN** `buildActor` monta o ator de um `ADMIN`, `SUPPORT` ou `ANALYST` (decisão do dono de #221: `ADMIN` não age em nome de usuário)
- **THEN** `actor.accountId` é o `userId` do próprio ator, e nenhum papel de plataforma altera isso

### Requirement: IAM não decide limite de plano
Limites e disponibilidade por plano SHALL permanecer em `PlanAccessService` (chamado pelo `PlanFeatureGuard`); `can` SHALL NOT consultar `Subscription` nem `Plan`. Rota com permissão e com plano SHALL exigir os dois.

#### Scenario: Tem permissão e não tem plano
- **WHEN** um ator com a permissão exigida e sem plano que inclua a funcionalidade chama a rota
- **THEN** a resposta é 403 vinda do `PlanFeatureGuard`, não do guard de permissão

#### Scenario: Tem plano e não tem permissão
- **WHEN** um ator com plano válido e sem a permissão exigida chama a rota
- **THEN** a resposta é 403 vinda do guard de permissão e o `PlanAccessService` não é consultado

### Requirement: Escopo de chave de API limitado às permissões do dono
O sistema SHALL calcular a permissão efetiva de uma chave de API como a interseção entre os escopos da chave (`ApiKeyScope` de `harden-api-keys-and-pii-retention`, mapeados para `products:read`, `affiliate-links:read` e `analytics:read`) e as permissões `ACCOUNT` do dono, avaliada por `can`. A chave SHALL NOT exceder o dono; rota de `public-api` sem permissão declarada SHALL ser negada.

#### Scenario: Chave com escopo suficiente acessa
- **WHEN** uma chave com escopo `PRODUCTS_READ`, de dono ativo, chama `GET /public-api/products`
- **THEN** a requisição é atendida

#### Scenario: Chave sem o escopo da rota é negada
- **WHEN** uma chave só com `PRODUCTS_READ` chama `GET /public-api/analytics/stats`
- **THEN** a resposta é 403 e a recusa entra no log de uso da chave

#### Scenario: Chave não excede o dono
- **WHEN** o dono perde a permissão `analytics:read` e uma chave sua com escopo `ANALYTICS_READ` chama `GET /public-api/analytics/stats`
- **THEN** a resposta é 403

#### Scenario: Dono desativado bloqueia a chave
- **WHEN** o dono é desativado e sua chave chama qualquer rota da API pública
- **THEN** a resposta é 403 imediatamente

#### Scenario: Rota pública sem permissão declarada é negada
- **WHEN** existe um controller de `public-api` coberto por `ApiKeyGuard` sem permissão declarada
- **THEN** o teste que percorre as rotas falha nomeando a rota

### Requirement: Concessão e revogação de permissão são auditadas
A sincronização do catálogo SHALL gravar em `AuditLog` `ACCESS_PERMISSION_GRANTED` ou `ACCESS_PERMISSION_REVOKED` para cada permissão adicionada a, ou removida de, um papel, com `userId` nulo (ação do sistema), `accountId` quando houver conta alvo e o papel e o código em `details`. A auditoria de `USER_ROLE_CHANGED` é de `enforce-role-hierarchy-isolation` e não é redefinida aqui.

#### Scenario: Permissão adicionada a um papel na sincronização
- **WHEN** o catálogo ganha `reports:read` no papel `ANALYST` e a sincronização roda
- **THEN** existe um `AuditLog` `ACCESS_PERMISSION_GRANTED` com `details` `{ role: 'ANALYST', permission: 'reports:read' }` e sem dado pessoal

#### Scenario: Permissão removida de um papel na sincronização
- **WHEN** o catálogo retira `reports:read` de `ANALYST` e a sincronização roda
- **THEN** existe um `AuditLog` `ACCESS_PERMISSION_REVOKED` com o mesmo `details`

#### Scenario: Sincronização sem diferença não audita
- **WHEN** a sincronização roda sem mudança no catálogo
- **THEN** nenhum `AuditLog` `ACCESS_*` é criado

### Requirement: A auditoria de acesso não guarda dado pessoal
O `details` das entradas `ACCESS_*` SHALL conter só códigos e identificadores, nunca e-mail, nome ou conteúdo de recurso, e a coluna SHALL ser a criada por `enforce-role-hierarchy-isolation` ou #77, nunca recriada por esta change.

#### Scenario: Trilha respeita a retenção de PII
- **WHEN** o job de retenção de `harden-api-keys-and-pii-retention` anula `ip` e `userAgent` de um registro antigo
- **THEN** `accountId` e `details` do registro permanecem e continuam sem dado pessoal

#### Scenario: Detalhes sem dado pessoal
- **WHEN** qualquer entrada `ACCESS_*` é gravada
- **THEN** `details` contém só chaves de código e identificadores (o teste falha se houver valor com `@` ou nome de pessoa sintético)

### Requirement: Negativas relevantes são registradas sem vazar dado
O sistema SHALL gravar `ACCESS_DENIED` quando a permissão negada for de escopo `PLATFORM` ou marcada como sensível, no máximo uma vez por minuto por (ator, permissão), com a permissão em `details` e sem corpo, query nem dados do recurso.

#### Scenario: Negativa de permissão de plataforma é registrada sem vazar dado
- **WHEN** um `USER` chama uma rota `@RequirePermission('users:update')` com um corpo contendo um e-mail
- **THEN** existe um `AuditLog` `ACCESS_DENIED` com a permissão em `details` e sem o corpo, o e-mail ou a query

#### Scenario: Negativas repetidas não inundam o log
- **WHEN** o mesmo ator é negado 50 vezes em um minuto na mesma permissão
- **THEN** existe exatamente 1 registro `ACCESS_DENIED` para esse par naquele minuto

### Requirement: Migração do @Roles segue expand/contract com papéis equivalentes
A migração SHALL expandir primeiro (tabelas e colunas aditivas, `User.accessRoleId` preenchido a partir de `User.role`), manter `@Roles`/`RolesGuard` e `@RequirePermission` coexistindo com `User.role` e `User.accessRoleId` gravados juntos, e só em change posterior remover `@Roles`, `RolesGuard`, `User.role` e o enum `Role`.

#### Scenario: Backfill cobre todos os usuários
- **WHEN** a migration de expansão termina
- **THEN** nenhum `User` tem `accessRoleId` nulo e, para todo usuário, o `code` do `AccessRole` coincide com `User.role`

#### Scenario: Escrita dupla mantém os dois campos iguais
- **WHEN** `UsersService.update` (cuja transação e auditoria são de `enforce-role-hierarchy-isolation`) muda o papel de um usuário
- **THEN** `User.role` e `User.accessRoleId` mudam na mesma transação e nunca divergem, mesmo se uma das escritas falhar, e a chave de cache do ator é removida depois do commit

#### Scenario: Coluna nova não vaza na saída do usuário
- **WHEN** `GET /auth/me` e o login devolvem o usuário
- **THEN** a resposta não contém `accessRoleId` (a allowlist `SelfUserDto` de #221 o deixa de fora)

#### Scenario: Os dois mecanismos coexistem até o corte
- **WHEN** uma rota ainda usa `@Roles('ADMIN')` e outra já usa `@RequirePermission('users:update')`
- **THEN** ambas decidem corretamente na mesma aplicação, sem nenhuma rota usando os dois ao mesmo tempo depois do corte do seu módulo

### Requirement: Teste de equivalência entre a matriz antiga e a nova
Antes do corte de cada módulo, um teste SHALL percorrer por reflexão todas as rotas com `@Roles` e provar que, para cada papel (`USER`, `SUPPORT`, `ADMIN`, `ANALYST`) e para o ator sem papel, a decisão antiga e a nova coincidem; a política do bot do Discord SHALL manter o comportamento por papel.

#### Scenario: Equivalência por rota
- **WHEN** o teste lê os metadados `@Roles` de cada rota e a permissão `@RequirePermission` que a substitui
- **THEN** para cada combinação (papel, rota) o conjunto de papéis aceitos pelo `@Roles` é idêntico ao conjunto de papéis que têm a permissão no catálogo; qualquer diferença falha o teste nomeando a rota e o papel

#### Scenario: A política do bot usa can
- **WHEN** `canReadAutomationLogsViaBot` (que em #221 já lê `role-matrix.ts`) decide a leitura de logs pelo bot
- **THEN** chama `can` com `automation-logs:read`, e o resultado para `USER`, `SUPPORT`, `ANALYST` e `ADMIN` é o mesmo de antes (só `ANALYST` e `ADMIN` leem)

#### Scenario: Rotas que #221 criou também migram
- **WHEN** o teste de equivalência roda depois de `enforce-role-hierarchy-isolation`
- **THEN** `POST/PUT/DELETE /products` (`products:write`) e `DELETE /feedback/admin/:id` (`feedback:delete-any`), que ganharam `@Roles('ADMIN')` naquela change, entram no mesmo teste e decidem igual por papel

### Requirement: A declaração de público da rota aceita permissão
`getRouteAudience` e o teste de varredura de `enforce-role-hierarchy-isolation` (`auth/permissions/route-audience.ts` e `route-audience.spec.ts`) SHALL tratar `@RequirePermission(...)` como declaração de público de staff equivalente a `@Roles(...)`: `getRouteAudience` devolve `{ permission }`; rota com permissão de escopo `PLATFORM` SHALL ser tratada como nunca delegável pelo guard `X-Acting-As`, e a de escopo `ACCOUNT` só é delegável a papel que a contenha.

#### Scenario: Audiência de rota com permissão
- **WHEN** `getRouteAudience` recebe o handler de `PATCH /users/:id` já migrado para `@RequirePermission('users:update')`
- **THEN** devolve `{ permission: 'users:update' }` e o escopo `PLATFORM` o marca como não delegável

#### Scenario: Teste de varredura aceita a nova declaração
- **WHEN** o teste de #221 roda com um handler que só tem `@RequirePermission`
- **THEN** o handler conta como tendo declarado seu público, e um handler com `@RequirePermission` e `@Roles` juntos falha

### Requirement: A decisão de acesso não vira consulta por rota
A decisão SHALL fazer no máximo 1 consulta ao banco para resolver o papel do ator em cache miss e 0 em cache hit, e nenhuma consulta para montar o conjunto de permissões do papel, que fica em memória.

#### Scenario: Cache hit não consulta o banco
- **WHEN** o mesmo ator faz duas decisões seguidas dentro do TTL
- **THEN** o Prisma é chamado no máximo 1 vez para as duas decisões

#### Scenario: Conjunto de permissões não gera consulta por rota
- **WHEN** 100 decisões são avaliadas para 4 papéis diferentes com o cache do ator frio
- **THEN** o número total de consultas ao banco é no máximo igual ao número de atores distintos

### Requirement: Cache do papel é curto e invalidado na mudança
O papel do ator SHALL ser guardado no Redis na chave `iam:actor:<userId>` com TTL de 30 segundos, e a chave SHALL ser removida na mesma operação que muda o papel ou `isActive`, depois do commit. Com o Redis indisponível, a decisão SHALL ler do banco e nunca conceder por falta de dado.

#### Scenario: Mudança de papel invalida o cache
- **WHEN** o papel de um usuário muda e, logo em seguida, ele chama uma rota que exige a permissão perdida
- **THEN** a resposta é 403 sem esperar o TTL

#### Scenario: Redis indisponível
- **WHEN** o Redis está fora e um `ADMIN` ativo chama uma rota `@RequirePermission('users:read')`
- **THEN** a decisão lê o banco e concede; e um `USER` chamando a mesma rota continua negado
