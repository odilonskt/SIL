## ADDED Requirements

### Requirement: A quota mensal de publicação é atômica sob concorrência
A checagem (`assertCanPublish`) e a criação do `SalesPost` SHALL rodar dentro de uma mesma transação que trava a
linha do usuário (`withUserQuotaLock`), de forma que `N` chamadas concorrentes de criação para o mesmo usuário,
quando restar espaço para apenas 1 publicação no plano, resultem em exatamente 1 sucesso e `N - 1` rejeições por
limite atingido.

#### Scenario: N chamadas concorrentes com espaço para 1
- **WHEN** o plano do usuário permite `L` publicações no mês, já existem `L - 1` publicações (`SCHEDULED`/`SENT`)
  nesse mês, e `N` chamadas de criação (`N ≥ 2`) rodam concorrentemente via `Promise.all` contra um Postgres real
- **THEN** exatamente 1 chamada sucede e as `N - 1` restantes falham com o erro de limite atingido (nunca mais de 1
  sucesso, nunca um erro diferente do limite)

#### Scenario: Sem contenção, comportamento usual
- **WHEN** uma única chamada de criação roda com espaço na quota
- **THEN** a publicação é criada normalmente, sem mudança de latência perceptível por causa do lock

### Requirement: Rascunho, cancelado e falho não contam para a quota mensal
`assertCanPublish` SHALL contar, para o limite mensal, só `SalesPost` com `status` em `SCHEDULED` ou `SENT` —
`DRAFT`, `CANCELED` e `FAILED` SHALL NOT contar.

#### Scenario: Rascunho de campanha semi-automática não gasta quota
- **WHEN** uma campanha `SEMI_AUTOMATIC` cria um `SalesPost` `DRAFT` ainda não aprovado
- **THEN** esse post não é contado por `assertCanPublish` até (se vier a ser) aprovado para `SCHEDULED`

#### Scenario: Post cancelado não gasta quota
- **WHEN** um `SalesPost` do mês foi `CANCELED` (rejeitado pelo dono)
- **THEN** esse post não conta para o limite mensal

#### Scenario: Post falho não gasta quota
- **WHEN** um `SalesPost` do mês terminou `FAILED`
- **THEN** esse post não conta para o limite mensal

### Requirement: A geração de link de afiliado tem a mesma proteção de concorrência
A checagem (`assertCanGenerateAffiliateLink`) e a criação do `AffiliateLink` SHALL rodar dentro do mesmo mecanismo
de lock de `withUserQuotaLock`, com a mesma garantia de exatamente 1 sucesso sob concorrência quando resta espaço
para 1.

#### Scenario: N gerações de link concorrentes com espaço para 1
- **WHEN** o plano do usuário permite `L` links de afiliado no mês, já existem `L - 1`, e `N` chamadas concorrentes
  de `AffiliateLinksService.create` (`N ≥ 2`) rodam via `Promise.all` contra um Postgres real
- **THEN** exatamente 1 sucede e as `N - 1` restantes falham com o erro de limite atingido

### Requirement: Os limites continuam centralizados em PlanAccessService
Nenhum novo ponto de checagem de quota SHALL consultar `Subscription`/`Plan` fora de `PlanAccessService` — a
atomicidade entra como um método novo (`withUserQuotaLock`) na mesma classe, não como lógica duplicada nos services
que chamam.

#### Scenario: Nenhuma query ad hoc nova
- **WHEN** se revisa o diff desta change
- **THEN** `sales-posts.service.ts`, `campaigns.service.ts` e `affiliate-links.service.ts` continuam sem nenhuma
  consulta direta a `prisma.subscription`/`prisma.plan`
