# Design

## Decisões do dono (perguntas abertas, com recomendação)

Enquanto o dono não responder, o `spec.md` adota a recomendação de cada item; só as decisões 2 e 4 mudam cenários.

### 1. O papel `ANALYST` continua existindo? Qual o escopo?

Estado: existe no enum e na migration `20261008010000_add_support_analyst_roles`, em 3 pontos de uso (`GET /analytics/dashboard`, `GET /automation/posts/admin/logs`, comando `/logs` do bot) e na UI de staff. Todos são leitura.

| Opção | Efeito |
|---|---|
| **Manter, somente leitura de métricas e logs de publicação (recomendada)** | Zero mudança de comportamento; o teste da matriz trava que `ANALYST` nunca escreve nem lê dado de conta individual (`/users`, `/support`). |
| Remover | Migration de dado e de enum (Postgres não remove valor de enum sem recriar o tipo); toca UI e bot; sem ganho de segurança. |
| Ampliar (ex.: ler usuários) | Mais um papel com dado pessoal; contra a minimização. |

Recomendação: manter e restringir por teste. Pendência já registrada em `fix-cross-user-data-exposure`: `admin/logs` hoje entrega nome e e-mail do dono da conexão a `ANALYST`; aquela change corrige; esta não toca.

### 2. `SUPPORT` vê dado pessoal completo ou mascarado?

Estado: `GET /users` e `GET /support/tickets/admin` devolvem nome e e-mail completos a `SUPPORT`. O e-mail de resposta é enviado pelo servidor (`MailService`), então o atendente não precisa do endereço para responder.

| Opção | Efeito |
|---|---|
| **E-mail mascarado para `SUPPORT`, completo para `ADMIN` (recomendada)** | Minimização; o atendente identifica a conta por nome, `id` e domínio parcial. Risco residual: a busca `?search=` por e-mail ainda confirma se um endereço completo existe (oráculo). Mitigação: para `SUPPORT` a busca por e-mail exige o endereço inteiro e é auditada; busca parcial só por nome. |
| Completo para `SUPPORT` | Mais simples; qualquer conta de suporte comprometida expõe toda a base de e-mails. |
| `SUPPORT` só vê usuário ligado a chamado aberto | Mais seguro e mais trabalho (modelo de "atribuição"); candidato a evolução com #140. |

Conflito a resolver na ordem de arquivamento: o requisito "Listagem nunca expõe segredos" de `add-specs-for-untested-modules/specs/user-administration` diz que o resultado tem `email`. Mascarar para `SUPPORT` exige ajustar aquele texto (um `MODIFIED` depois que ele for arquivado) ou arquivá-lo já com a exceção.

### 3. `ADMIN` pode agir em nome de um usuário?

Hoje não: nenhuma rota permite. A conta delegada (#190) é convite do **dono**, não privilégio de papel.

Recomendação: **não**. `ADMIN` administra (papel, ativação, moderação), não usa a conta de outro. "Ver como" para suporte, se um dia existir, é read-only, com motivo e auditoria, e fica numa change própria. O contrato do `spec.md` (identidade efetiva nunca ganha papel de staff) já impede o `X-Acting-As` de virar atalho de admin.

### 4. Política do último `ADMIN`

| Opção | Efeito |
|---|---|
| **Nunca zerar os `ADMIN` ativos; 409 ao rebaixar ou desativar o último (recomendada)** | Regra simples, checada na transação; a recuperação, se ainda assim ocorrer (migration, banco), é por seed/SQL operado pelo dono. |
| Exigir 2 `ADMIN` ativos sempre | Mais robusto, mas trava o primeiro deploy e o ambiente de dev (um único admin de seed). |
| Permitir, com alerta | Aceita o trancamento da plataforma. |

A recomendação também fixa: `ADMIN` **pode** promover outro `ADMIN` e **pode** rebaixar outro `ADMIN` enquanto sobrar um ativo. Atribuir papel de posto maior que o do autor é negado; com os papéis de hoje só o `ADMIN` muda papel, então a regra fica como função pura testada, pronta para um papel intermediário futuro.

## Decisão A: teste de varredura em vez de guard global de papéis

Alternativa: registrar o `RolesGuard` como `APP_GUARD` e negar em runtime toda rota sem declaração. Fecha a classe de erro por construção, mas muda o comportamento de ~60-70 rotas de uma vez, e rotas com guard próprio (chave de API, OAuth, `PlanFeatureGuard`) exigiriam exceções, o que é risco de regressão em produção sem ganho imediato.

| Opção | Contras |
|---|---|
| `APP_GUARD` com negar por padrão em runtime | Muda 60-70 rotas ao mesmo tempo; precisa lidar com guards próprios |
| **Declaração explícita (`@Public`/`@SelfService`/`@Roles`) + teste que falha na build (escolhida)** | Não pega rota registrada fora dos controllers (provider dinâmico); aceitável, o repositório só usa controllers |

Escolhida a segunda; o runtime continua como está. Se um dia o teste for contornado, promover para `APP_GUARD` é uma change própria. O helper `getRouteAudience` serve aos dois caminhos (teste hoje, guard de `X-Acting-As` amanhã).

## Decisão B: auditoria com valor anterior e novo

`AuditLog` (`prisma/schema.prisma:139-152`) tem `ip` e `userAgent` mas nenhum campo estruturado. Opções: (a) coluna `details Json?` nullable, migration aditiva, sem backfill; (b) codificar em `action` (`USER_ROLE_CHANGED:USER->SUPPORT`), que polui o campo e dificulta consulta; (c) esperar a #77. **Recomendação:** tarefa 0.3 verifica se a #77 já criou o campo; se sim, usar; se não, (a) nesta change, com o nome `details`, para a #77 reaproveitar. Nunca (b). A migration é nova (não editar as existentes) e não toca dado.

## Decisão C: `@SelfService()` é só metadado

O decorator não autoriza nada, só declara intenção para o teste e para o guard de delegação. O escopo por `userId` continua sendo feito na consulta de cada service (`where: { userId }`), regra já existente do repositório; o spec `owned-resource-writes` cobre a escrita. Marcar ~60-70 handlers é mecânico; para reduzir ruído, o decorator vale na classe quando todas as rotas do controller são de usuário dono.

## Decisão D: moderação de feedback por rota própria

Hoje a rota do dono tem um `if (role === 'ADMIN')` no service. Separar em `DELETE /feedback/admin/:id` tira o bypass da rota de usuário e dá um ponto para auditar. Custo: o frontend (`feedback-list.tsx:118`, que chama `DELETE /feedback/:id` para todos) precisa chamar a rota nova quando quem apaga é `ADMIN` e não é o dono (tarefa do grupo 5; a confirmar se a UI oferece apagar feedback alheio a admin).

## Ordem e riscos

- Depois de `enforce-account-deactivation` (mesma transação em `UsersService.update`) e de `add-specs-for-untested-modules` (caracterização de `/users`); antes das issues #213-#215.
- `split-auth-service` move `sanitizeUser`; rodar depois dela ou rebasear o grupo de `SelfUserDto`.
- Risco: a allowlist de `SelfUserDto` esconder um campo que a UI usa. Mitigação: `type-check` do frontend e busca por uso antes de remover (tarefa 4.3).
- Risco: a contagem de `ADMIN` ativos dentro da transação em Postgres precisa de isolamento `Serializable` (ou `SELECT ... FOR UPDATE` das linhas de `ADMIN`) para fechar a corrida. A suíte unitária mocka o Prisma e não prova isso; o teste real contra o banco da tarefa 2.7 é a prova, e fica "a confirmar" se o ambiente de teste sobe Postgres.
- Sem migration destrutiva e sem `migrate reset`: validação com `prisma migrate deploy`.
