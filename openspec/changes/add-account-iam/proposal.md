## Why

Hoje a autorização do produto não tem um lugar só. Conferido no código (`packages/backend/src`):

- **`RolesGuard` + `@Roles()`**: 17 rotas em 9 controllers (`analytics`, `automation/sales-posts`,
  `automation/social-connections`, `categories`, `health`, `legal`, `products`, `support`, `users`). O guard **não é
  global**: precisa de `@UseGuards(RolesGuard)` junto de `@Roles`; hoje os 17 estão pareados, mas um `@Roles` sem o guard
  vira rota aberta a qualquer logado. Cada rota faz 1 consulta ao banco para reler o papel (`roles.guard.ts:26-30`).
- **Papel por `if` fora do guard**, repetido em 3 pontos: `feedback.service.ts:198` (ADMIN apaga feedback alheio),
  `products.service.ts:349` (`assertAdmin`) e `discord-bot/domain/automation-log-access.policy.ts` (lista
  `['ADMIN', 'ANALYST']` duplicada à mão do `@Roles` de `admin/logs`). A #221 remove os dois `if` de service (viram
  `@Roles('ADMIN')` e uma rota `DELETE /feedback/admin/:id`, o que leva os `@Roles` de 17 para cerca de 21) e põe o bot
  na constante de `role-matrix.ts`; esta change herda esse estado (conferir a contagem na hora de aplicar).
- **Plano**: `PlanFeatureGuard` em 12 rotas (`sales-posts` 5, `social-connections` 4, `tiktok-shop` 3), cada uma com
  consulta própria a `PlanAccessService.hasApiAccess`.
- **Chave de API**: `ApiKeyGuard` cobre 8 rotas (`public-api`: `products` 3, `affiliate-links` 1, `analytics` 4) e hoje
  só checa plano e cota; **a chave dá acesso a tudo que o dono acessa na API pública** (`ApiKey` não tem escopo em
  `schema.prisma:377-394`).
- **Posse**: `where: { userId }` espalhado em 26 services (96 ocorrências de `where` com `userId`). Correto, mas
  sem relação formal com permissão: ninguém consegue responder "o que o papel X pode fazer" sem ler código.
- **Modelo de dados**: `enum Role { USER ADMIN SUPPORT ANALYST }` (`schema.prisma:539`) em `User.role`. O repo manda
  dado de domínio em tabela, não em enum (skill `nestjs-seguranca-solid`, `modelagem-relacional.md`); papel e permissão
  são dado de domínio e já mudaram por migration (`20261008010000_add_support_analyst_roles`).
- **Auditoria**: `AuditLog.action` é texto livre e a tabela não guarda a conta alvo. A troca de papel sem IP nem de/para
  (issue #77) é corrigida pela #221, que também cria a coluna de detalhes (`AuditLog.details`).

Quem sente: o dono da plataforma (não consegue auditar nem delegar acesso sem copiar a lógica de papéis de novo) e quem
vai construir a conta compartilhada (#190, #213, #214, #215), que hoje criaria um **segundo** modelo de papel
(`VIEWER`/`OPERATOR` com allowlist de rotas própria) ao lado do `Role` da plataforma.

Dependência: `enforce-role-hierarchy-isolation` (issue #221, `openspec/changes/enforce-role-hierarchy-isolation/`) é
dona de: a matriz papel x capacidade (`auth/permissions/role-matrix.ts`), negar por padrão com toda rota declarando
seu público (`@Public()`, `@SelfService()`, `@Roles()` + `getRouteAudience` + `route-audience.spec.ts`), as regras de
escalada e do último `ADMIN` em `UsersService.update`, o papel lido do banco, a auditoria de `USER_ROLE_CHANGED` com
IP e de/para (coluna `AuditLog.details`), o DTO de saída por público (`SelfUserDto`) e as 4 decisões do dono
(`ANALYST` só leitura; `SUPPORT` com e-mail mascarado; `ADMIN` não age em nome de usuário; nunca zerar os `ADMIN`
ativos). Esta change **parte dela e não redefine nada disso**: representa a matriz dela como permissões e acrescenta o
serviço de decisão, o escopo de conta e o escopo de chave. Ordem: `enforce-account-deactivation` e `split-auth-service`
-> `enforce-role-hierarchy-isolation` (#221) -> esta (compatível com a ordem declarada na #221).

## What Changes

- **Catálogo de permissões** `recurso:ação`, fonte única em código, materializado por sincronização idempotente nas
  tabelas novas `Permission`, `AccessRole` e `AccessRolePermission` (papéis do sistema `USER`, `SUPPORT`, `ADMIN`,
  `ANALYST` como pacotes de permissões, com `code` estável).
- **Serviço único de decisão** `can(actor, permission, resource?)` e o decorator `@RequirePermission(...)` (guard
  correspondente), negando por padrão; permissão desconhecida nega.
- **Decisão = permissão E escopo da conta**: permissão de escopo `ACCOUNT` só vale sobre recurso da conta efetiva do
  ator; permissão de escopo `PLATFORM` só é dada a papéis de plataforma. `where: { userId }` nos services **continua**
  (defesa em profundidade).
- **Escopo de chave de API por permissão**: a permissão efetiva da chave é a interseção entre seus escopos e as
  permissões do dono; nunca excede o dono. Consome o `ApiKeyScope` de `harden-api-keys-and-pii-retention` (não cria um
  segundo modelo de escopo).
- **Auditoria do que o IAM decide**: concessão e revogação de permissão a um papel (pela sincronização do catálogo) e
  negativas de permissões sensíveis, sem vazar dado e sem inundar o log. A auditoria de troca de papel (`USER_ROLE_CHANGED`,
  IP, de/para, mesma transação) é da #221, e a coluna `details` também; esta change só acrescenta `AuditLog.accountId`.
- **Migração expand/contract**: `@Roles` e `@RequirePermission` coexistem; teste de equivalência por reflexão
  (matriz antiga x nova por rota); escrita dupla `User.role` e `User.accessRoleId` (um acréscimo pequeno em `UsersService.update`, num PR depois do
  da #221); a política do bot e as rotas `@Roles` (inclusive as que a #221 cria) passam a usar `can()`/`@RequirePermission`;
  `getRouteAudience` e o teste de varredura da #221 passam a aceitar `@RequirePermission` como declaração de público.
- **Desempenho**: a decisão não faz consulta nova por rota sem cache (cache curto do papel do ator no Redis,
  invalidação imediata na mudança de papel ou de `isActive`; matriz papel x permissão em memória).
- **`design.md`** registra o corte com a conta delegada (#190, #213, #214, #215), o que muda em cada uma, a relação com
  #111, #77, `fix-cross-user-data-exposure` e `harden-api-keys-and-pii-retention`, e as perguntas abertas ao dono.
- **Fora de escopo**: tudo que a #221 é dona (matriz papel x capacidade, negar por padrão com declaração de público,
  escalada de papel, último `ADMIN`, papel lido do banco, `sanitizeUser`/DTO de saída, mascaramento de e-mail para
  `SUPPORT`); autenticação (login, 2FA, sessão); IAM de nuvem; **tela de papéis** (frontend) fica para depois
  do primeiro corte; papéis customizados por conta; tabela de membros/delegação (é a `AccountDelegation` de #213);
  guard `X-Acting-As` (#214); escopo mínimo por padrão em chaves novas; a **fase contract** (remover `@Roles`,
  `RolesGuard`, `User.role` e o enum `Role`), que vira change própria depois de estável em produção; migrar as rotas
  que hoje só exigem login e `where: { userId }` (continuam como estão); limites de plano (seguem em
  `PlanAccessService`).

## Capabilities

### New Capabilities
- `account-iam`: catálogo de permissões, papéis como conjuntos de permissões, decisão única de acesso com escopo de
  conta, escopo de chave de API por permissão, auditoria da decisão e migração do `@Roles`.

### Modified Capabilities
Nenhuma. `owned-resource-writes` (posse em escrita) permanece como está e é reaproveitada.

## Impact

- `packages/backend/prisma/schema.prisma` + migration nova: tabelas `Permission`, `AccessRole`, `AccessRolePermission`;
  `User.accessRoleId` (opcional, preenchido a partir de `User.role`); `AuditLog.accountId` (opcional; a coluna
  `details` é da #221). Só aditivo: **o agente `migrations` roda antes do `backend`**.
- Novo módulo `packages/backend/src/modules/iam/` (catálogo, serviço `can`, guard, decorator, sincronização, cache);
  tocam `auth/guards/roles.guard.ts` (coexistência), `auth/permissions/route-audience.ts` e `route-audience.spec.ts`
  (da #221; só aceitar `@RequirePermission`), `users/users.service.ts` (só escrita dupla e remoção do cache, depois da #221),
  `discord-bot/domain/automation-log-access.policy.ts` (e seu uso em `discord-bot.service.ts:139`), os controllers com
  `@Roles` e `api-keys/guards/api-key.guard.ts`. Não toca `sanitizeUser` nem as regras de hierarquia.
- Reaproveita `shared/redis` (criado por outra change; se ainda não existir, mesma interface) e `shared/plan-access`.
- Sem variável de ambiente nova no primeiro corte (TTL do cache é constante com comentário; se virar configurável, entra em
  `config/env.schema.ts` antes de usar).
- Coordenação: `enforce-role-hierarchy-isolation` (#221, antes de tudo aqui), `harden-api-keys-and-pii-retention` (antes do
  grupo de chaves), #77 (IP na auditoria, junto com a #221), #213/#214/#215 (consumidores), #111 (novas permissões no
  catálogo).
