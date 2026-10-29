## Contexto

IAM aqui é **autorização dentro do produto** (quem pode o quê, em qual conta), não IAM de nuvem. Autenticação (login, 2FA,
sessão) fica fora. Os fatos do código estão no `proposal.md`. O que não foi possível confirmar vai marcado "a confirmar" (a #221 deixou de ser um deles: foi lida).

## Relação com `enforce-role-hierarchy-isolation` (#221): quem é dona de quê

Lidas a spec, o `design.md` e as `tasks.md` da #221. Cada assunto tem uma dona só; esta change nunca abre PR na mesma
linha que a #221 enquanto ela não estiver mergeada.

| Assunto | Dona | O que esta change faz |
|---|---|---|
| Matriz papel x capacidade (`auth/permissions/role-matrix.ts`), posto dos papéis, `@Roles` tipado | #221 | Representa as capacidades como permissões `PLATFORM`; teste compara os papéis de cada permissão com os da capacidade em `role-matrix.ts`. Não redefine a matriz. |
| Negar por padrão com declaração de público (`@Public()`, `@SelfService()`, `@Roles()`), `getRouteAudience`, `route-audience.spec.ts` | #221 | Só estende: `@RequirePermission` conta como declaração de staff e `getRouteAudience` devolve `{ permission }`. Edição pequena nos dois arquivos, num PR **depois** do merge da #221. |
| `@Roles` sem `RolesGuard` falha na build | #221 | Reaproveita; não repete o teste. |
| Escalada de papel e último `ADMIN` (`UsersService.update`, transação serializável, 409) | #221 | Nada. |
| Papel lido do banco, nunca da claim do JWT | #221 | O cache `iam:actor` só guarda o valor lido do banco e é invalidado na mudança; não é uma segunda fonte. |
| `USER_ROLE_CHANGED` com IP e de/para, na mesma transação | #221 (e #77 para o IP geral) | Nada. |
| Coluna de detalhes do `AuditLog` | #221 cria `AuditLog.details Json?` (tarefa 0.3: usa a da #77 se ela já a criou) | **Usa `details`; não cria `metadata`.** Cria só `AuditLog.accountId`. |
| `sanitizeUser` / `SelfUserDto` (allowlist), mascarar e-mail de `SUPPORT`, auditoria de leitura por staff | #221 (move com `split-auth-service`) | Nada; só testa que `accessRoleId` não vaza em `/auth/me`. |
| Remoção dos `if` de papel em `products.service.ts` e `feedback.service.ts` | #221 (viram `@Roles('ADMIN')` e `DELETE /feedback/admin/:id`) | Migra essas rotas junto com as outras; não toca os services. |
| Política do bot (`automation-log-access.policy.ts`) | #221 põe na constante da matriz | Depois, passa a chamar `can`. |

**Única linha em comum, `UsersService.update`:** a #221 é dona da transação (hierarquia, último `ADMIN`, auditoria, e a
extensão da transação de desativação de `enforce-account-deactivation`). Esta change acrescenta **depois**, num PR
próprio, só duas coisas: gravar `accessRoleId` junto de `role` e remover a chave `iam:actor:<userId>` depois do commit.
Nenhum PR desta change abre antes do merge da #221. A mesma regra vale para `sanitizeUser`: esta change não o toca.

**Ordem de arquivamento e de PR (compatível com a #221):** `enforce-account-deactivation` e `split-auth-service` (e
`add-specs-for-untested-modules`) -> `enforce-role-hierarchy-isolation` -> `add-account-iam` -> #213 -> #214 -> #215.
A #221 declara estar depois de `enforce-account-deactivation` e `add-specs-for-untested-modules` e antes de #213-#215, e
pede que `split-auth-service` venha antes do seu grupo 4.3; esta change vem depois de todas elas, então a ordem é
compatível. Se `enforce-role-hierarchy-isolation` for aplicada sem `details`, o grupo 1 deste IAM espera por ela (não cria
a coluna).

**As 4 decisões do dono da #221 valem aqui (adotadas as recomendações enquanto ele não responde):**

1. `ANALYST` só leitura: o papel `ANALYST` do catálogo tem só `platform-analytics:read` e `automation-logs:read` (cenário
   de teste: nenhuma permissão de escrita nem de dado de conta individual).
2. `SUPPORT` com e-mail mascarado: é decisão de DTO da #221, não do catálogo. `SUPPORT` mantém só `users:read`,
   `support-tickets:read` e `support-tickets:update`.
3. `ADMIN` não age em nome de usuário: `buildActor` de papel de staff tem `accountId = userId` sempre; permissão
   `PLATFORM` nunca vira acesso à conta de outro (cenário "Admin com permissão de plataforma não ganha posse").
4. Nunca zerar os `ADMIN` ativos: regra do `UsersService.update` da #221; esta change não cria caminho paralelo (papéis do
   sistema só mudam por catálogo e deploy, nunca por API).

Se a resposta do dono mudar a matriz, o catálogo acompanha (o teste de equivalência lê `role-matrix.ts` e os `@Roles`).

## Decisões

### 1. Catálogo em código, tabelas como leitura

- **Escolha:** `modules/iam/permission-catalog.ts` é a fonte única (permissões, papéis do sistema e o conjunto de cada
  um). Uma sincronização idempotente (`iam:sync`, roda no deploy depois do `migrate deploy` e no teste) grava
  `Permission`, `AccessRole`, `AccessRolePermission`. `code` é estável; permissão removida do catálogo vira `isActive =
  false`, nunca é apagada (auditoria antiga referencia o código).
- **Por quê em código:** `@RequirePermission('users:read')` precisa ser verificável em build (tipo e teste que percorre as
  rotas); uma migration de dados não dá isso e duplicaria a lista.
- **Por quê tabelas mesmo assim:** é a regra do repo (dado de domínio em tabela) e o que permite papéis customizados por
  conta depois sem outra migração de modelo.
- **Alternativa rejeitada:** só tabela + seed por migration (fonte única no banco). Verificação em build exigiria subir
  banco e a lista de códigos seria repetida no código.
- **Alternativa rejeitada:** manter `enum Role` e uma constante `ROLE_PERMISSIONS`. Resolve o `if` espalhado, mas deixa o
  papel preso em enum (nome novo = migration de enum) e impede o papel de delegação (`VIEWER`/`OPERATOR`) de entrar no
  mesmo modelo.
- Nome `AccessRole` (não `Role`) para não colidir com o `enum Role` durante a coexistência.

### 2. Escopo: `PLATFORM` x `ACCOUNT`

- `PLATFORM`: vale sobre recursos de qualquer conta (`users:read`, `products:moderate`...); só papéis de plataforma
  (`ADMIN`, `SUPPORT`, `ANALYST`) os têm.
- `ACCOUNT`: vale só sobre recurso cuja posse é a conta efetiva do ator. Todo usuário é dono da própria conta, então
  todo papel de sistema contém todas as permissões `ACCOUNT`.
- `can(actor, permission, resource?)` com `actor = { userId, accountId, accessRoleCode }`. Hoje `accountId = userId`. A
  delegação (#214) só preenche `accountId` com o dono e o papel do delegado; `can` não muda.
- **A permissão nunca substitui o `where: { userId }`** (96 ocorrências em 26 services continuam). O IAM responde "pode
  fazer isto?"; a posse responde "neste registro?". Remover a segunda por causa da primeira seria o erro clássico.
- `ownerOnly`: marca permissões que nenhum papel de delegado pode conter (credencial de canal, chave de API, plano,
  cobrança, exclusão da conta, gestão de delegados). O primeiro corte só traz o campo e a validação; as permissões
  concretas entram no catálogo quando #214 migrar essas rotas (o catálogo é aditivo).

### 3. Catálogo do primeiro corte (derivado dos `@Roles` e do estado pós-#221)

`PLATFORM`: `users:read` (ADMIN, SUPPORT), `users:update` (ADMIN), `categories:write` (ADMIN), `products:moderate`
(ADMIN), `platform-analytics:read` (ADMIN, ANALYST), `automation-logs:read` (ADMIN, ANALYST), `platform-connections:read`
(ADMIN), `support-tickets:read` e `support-tickets:update` (ADMIN, SUPPORT), `status:manage` (ADMIN), `legal:notify`
(ADMIN), `products:write` (ADMIN; `POST/PUT/DELETE /products`, que a #221 passa a `@Roles('ADMIN')`),
`feedback:delete-any` (ADMIN; `DELETE /feedback/admin/:id`, rota criada pela #221). `ACCOUNT`: `products:read`, `affiliate-links:read`, `analytics:read` (os três
escopos de `ApiKeyScope`). Os nomes são proposta; mudar um nome antes do primeiro merge é barato, depois é migration.
Rota nova do #111 entra depois (`admin-users:read`, `subscriptions:adjust`, `audit-logs:read`).

### 4. Cache e invalidação (desempenho)

Hoje cada rota com `@Roles` faz 1 consulta (`RolesGuard`) e os dois `if` inline fazem outra. Alvo: no máximo 1 consulta em
cache miss, 0 em hit. Papel do ator em `iam:actor:<userId>` (Redis, TTL 30 s, JSON só com `accessRoleCode` e
`isActive`); `DEL` na mesma operação que muda papel ou `isActive`, depois do commit; a matriz papel x permissão é
imutável em tempo de execução no primeiro corte (papéis fixos), então fica em memória e recarrega após o `iam:sync`.
Redis fora: lê do banco (nunca concede por falta de dado). **Risco:** `DEL` falhar deixa o papel antigo por até 30 s;
mitigação: TTL curto, `DEL` com uma repetição, e o rebaixamento já apaga as sessões (`users.service.ts:73`). Quando
houver papel customizado, a matriz também precisará de invalidação compartilhada (por isso é pergunta ao dono, não
decisão).

### 5. Auditoria

`AuditLog` ganha só `accountId` (opcional) nesta change; `userId` continua sendo o **ator**. A coluna de detalhes é a
`details Json?` da #221 (ou da #77, se chegar antes): este IAM a usa e não cria outra. Ações próprias do IAM:
`ACCESS_PERMISSION_GRANTED`/`ACCESS_PERMISSION_REVOKED` (pela sincronização, `userId` nulo, `details { role, permission }`)
e `ACCESS_DENIED`. `USER_ROLE_CHANGED` é da #221. O IP vem do mesmo mecanismo que #221/#77 usam; `ACCESS_DENIED` só para
permissão `PLATFORM` ou sensível e deduplicado por minuto (`iam:deny:<userId>:<code>`, `SET NX EX 60`), para a trilha
não virar vetor de inundação nem de vazamento.

### 6. Migração expand/contract (ordem)

1. **Expand** (agente `migrations`): tabelas novas, `User.accessRoleId` e colunas de `AuditLog` opcionais, backfill de
   `accessRoleId` a partir de `User.role` (em lotes, idempotente). Nada é removido. Não editar migration já criada.
2. **Coexistência**: `@Roles`/`RolesGuard` seguem; `@RequirePermission` entra; `users.service` grava `role` e
   `accessRoleId` na mesma transação. Teste de equivalência por reflexão (lê os metadados `@Roles`, então acompanha a
   matriz que `enforce-role-hierarchy-isolation` deixar, em vez de uma tabela escrita à mão).
3. **Corte por módulo**: troca `@Roles` por `@RequirePermission` e remove `@UseGuards(RolesGuard)` do módulo no mesmo PR;
   a política do bot vira `can` (os `if` de `products.service.ts` e `feedback.service.ts` já saíram na #221).
4. **Contract**: change própria depois de estável em produção (sem `@Roles` no código, `accessRoleId` não nulo,
   `RolesGuard` sem uso): remove `@Roles`, `RolesGuard`, `User.role`, o enum `Role` e a claim `role` do JWT. **Fora desta
   change.** Reverter o corte de um módulo é voltar o decorator; as tabelas novas ficam.

## Relação com a conta delegada (#190, #213, #214, #215)

**Corte proposto: o IAM entrega o modelo de permissões e a decisão de acesso; a delegação é um consumidor.** Só existe
um modelo de papel: `AccessRole`. Não fecho nem edito as issues; o que muda em cada uma:

- **#190 (decisão do dono pendente):** `VIEWER` e `OPERATOR` deixam de ser um enum próprio e passam a ser `AccessRole`
  de escopo conta (conjuntos de permissões `ACCOUNT`). A pergunta de quais papéis existem continua do dono; a de como
  representá-los fica respondida aqui. "Papéis customizados" segue fora de #190 e vira a pergunta 1 abaixo.
- **#213 (modelo e convite):** `AccountDelegation` é a tabela de membros (este IAM **não cria** outra). O campo `role`
  vira FK `accessRoleId` para `AccessRole` e a migration valida que o papel não contém permissão `ownerOnly`. Teto de
  delegados continua em `PlanAccessService` (há `Plan.maxTeamMembers`, hoje só lido em `payments.service.ts:43`).
- **#214 (guard `X-Acting-As`):** a "matriz de permissões por papel em um único arquivo, por allowlist de rotas" **é** o
  catálogo deste IAM; não escrever uma segunda. O guard consulta `getRouteAudience` (contrato da #221: rota de staff nunca é delegável), valida a
  delegação `ACTIVE`, resolve `actor.accountId` e o papel do delegado e deixa `can` decidir. Rota `self-service` sem
  `@RequirePermission` de escopo `ACCOUNT` com `X-Acting-As` é negada (a allowlist por papel passa a ser "permissões do
  papel x rotas que as declaram"). Mensagem igual para dono inexistente e sem
  delegação continua sendo requisito do #214.
- **#215 (auditoria e revogação):** `actorId`/`ownerId` = `AuditLog.userId`/`accountId` definidos aqui; o #215 só
  grava as ações delegadas. A revogação imediata reutiliza a invalidação de cache (chave `iam:member:<ownerId>:<delegateId>`
  com `DEL` na revogação). O job que reverifica a delegação antes de rodar (#215) deve chamar `can`, não reimplementar.
- **Ordem sugerida:** `enforce-account-deactivation` e `split-auth-service` -> `enforce-role-hierarchy-isolation` (#221) ->
  `add-account-iam` -> #213 -> #214 -> #215.

## Relação com as demais

- **#111 (admin):** as rotas novas (`overview`, `subscription/adjust`, `audit-logs`) devem nascer com
  `@RequirePermission` (novas permissões `PLATFORM` no catálogo), não com `@Roles`. `GET /admin/audit-logs` lê o que
  este IAM grava (`ACCESS_*`) e o que a #221 grava (`USER_ROLE_CHANGED`); a regra de #111 de o admin não alterar a própria conta continua no
  service.
- **#77:** dona de passar o IP aos services e das ações `LOGIN_FAILED` etc.; a #221 cobre a parte de papel e ativação.
  Este IAM só usa o mesmo mecanismo para as ações de acesso e não duplica `USER_ROLE_CHANGED` nem a coluna de detalhes.
- **`fix-cross-user-data-exposure`:** ortogonal (formato da resposta, `select`). `can` devolve decisão, nunca dado. A
  correção de `findRandomApproved` por `apiKeyUserId` é pré-requisito para a chave valer só para o dono.
- **`harden-api-keys-and-pii-retention`:** dona do `ApiKey.scopes` (enum `ApiKeyScope`, padrão "todos", rota sem escopo
  negada). Este IAM não cria segundo escopo: mapeia `ApiKeyScope` para os três códigos e aplica a interseção com o dono.
  Sem dois modelos: o enum fica como representação armazenada até a fase contract trocá-lo por códigos do catálogo.
  Confirmado: hoje `ApiKey` não tem escopo (`schema.prisma:377-394`) e todas as 8 rotas de `public-api` aceitam qualquer
  chave válida.
- **`enforce-role-hierarchy-isolation` (#221):** ver a tabela de donas no início. O decorator de público é
  `@SelfService()` (ao lado de `@Public()` e `@Roles()`), o helper é `getRouteAudience` e o teste que varre os controllers é
  `auth/permissions/route-audience.spec.ts`. Contrato para a #214: `{ roles }` (hoje) e `{ permission }` de escopo
  `PLATFORM` (depois) nunca são delegáveis; `self-service` só é delegável quando a rota declara uma permissão `ACCOUNT`
  que o papel do delegado contém.

## Perguntas abertas ao dono

1. **Papéis customizados por conta?** Recomendação: **só papéis fixos agora**. Customizar exige UI, invalidação
   compartilhada da matriz, teto por plano e revisão de escalada por papel criado. Se vier, é recurso de plano via
   `PlanAccessService` (novo limite), e entra depois da delegação (#190) estável.
2. **Granularidade das permissões?** Recomendação: **grossa no início** (`recurso:ação` com `read`, `write`/`update`,
   ações de negócio como `moderate`), uma permissão por capacidade que hoje tem `@Roles` distinto. Dividir depois é
   aditivo (um código vira dois, com os dois no papel); juntar é migration de dados. Permissão por campo ou por registro
   fica fora.
3. **Escopo de chave de API nesta change ou na seguinte?** Recomendação: **a seguinte para o escopo mínimo por padrão**.
   O escopo em si já vem de `harden-api-keys-and-pii-retention`; esta change só aplica a interseção com o dono. Trocar o
   padrão de "todos" para "mínimo" quebra o `packages/mcp` e clientes atuais; precisa de aviso e de o MCP enviar
   escopos explícitos primeiro.
4. **Relação com a delegação #190?** Recomendação: **a descrita acima** (IAM primeiro, delegação como consumidor), e
   só então o dono decide os papéis `VIEWER`/`OPERATOR` e quem consome cota.

## Riscos

- Corte errado de um módulo abre ou fecha rota: mitigado pelo teste de equivalência por reflexão e por corte por módulo.
- `@Roles` sem `RolesGuard` já é rota aberta hoje; o teste de rotas deve também falhar para essa combinação (cobre o
  estado atual e protege a coexistência).
- Cache de papel obsoleto por até 30 s se o `DEL` falhar (ver decisão 4).
- Backfill em tabela grande: em lotes, idempotente; `accessRoleId` fica opcional até o contract.
- Dependência não mergeada: se `enforce-role-hierarchy-isolation` mudar a matriz (por exemplo o papel `ANALYST`), o
  catálogo acompanha; a spec descreve a matriz **atual** e o teste de equivalência lê os metadados reais.
