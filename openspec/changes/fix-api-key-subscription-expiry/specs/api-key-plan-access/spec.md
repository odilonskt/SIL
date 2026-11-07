## ADDED Requirements

### Requirement: `PlanAccessService` expõe o acesso à API pública por chave
`PlanAccessService` SHALL expor `hasApiAccess(userId)`, devolvendo `{ hasAccess, maxApiRequestsPerMonth }`, onde
`hasAccess` SHALL ser `true` somente quando existir uma `Subscription` do usuário com `status === 'ACTIVE'` e
(`expiresAt` nulo ou `expiresAt` no futuro) e `plan.apiEnabled === true`. `maxApiRequestsPerMonth` SHALL refletir o
`Plan.maxApiRequestsPerMonth` da assinatura, independente de `hasAccess`.

#### Scenario: Assinatura vigente com `apiEnabled`
- **WHEN** a assinatura do usuário está `ACTIVE`, sem `expiresAt` ou com `expiresAt` no futuro, e o plano tem
  `apiEnabled = true`
- **THEN** `hasApiAccess` devolve `hasAccess: true` e o `maxApiRequestsPerMonth` do plano

#### Scenario: Assinatura vencida
- **WHEN** a assinatura do usuário está `ACTIVE` mas `expiresAt` já passou, mesmo com `apiEnabled = true`
- **THEN** `hasApiAccess` devolve `hasAccess: false`

#### Scenario: Status diferente de `ACTIVE`
- **WHEN** a assinatura do usuário tem `status` igual a `CANCELED`, `PAST_DUE` ou qualquer valor diferente de
  `ACTIVE`, mesmo sem `expiresAt` vencido
- **THEN** `hasApiAccess` devolve `hasAccess: false`

#### Scenario: Plano sem `apiEnabled`
- **WHEN** a assinatura está `ACTIVE` e vigente, mas o plano tem `apiEnabled = false`
- **THEN** `hasApiAccess` devolve `hasAccess: false`

#### Scenario: Sem assinatura
- **WHEN** o usuário não tem `Subscription`
- **THEN** `hasApiAccess` devolve `hasAccess: false` e `maxApiRequestsPerMonth: null`

### Requirement: `ApiKeyGuard` decide acesso ao plano exclusivamente via `PlanAccessService`
`ApiKeyGuard` SHALL NOT fazer `select`/consulta própria a `Subscription` ou `Plan` (nem aninhada na consulta de
`ApiKey`). A decisão de recusar com "O plano atual da conta não inclui acesso à API" SHALL vir de
`PlanAccessService.hasApiAccess(apiKey.userId)`.

#### Scenario: Assinatura vencida recebe 403 com a mensagem de plano
- **WHEN** `GET /api/v1/public-api/products/random` chega com `X-API-Key` de uma chave válida (não revogada, não
  expirada) cujo dono tem assinatura `ACTIVE` com `expiresAt` de ontem
- **THEN** a resposta é 403 com a mensagem `"O plano atual da conta não inclui acesso à API"`, e a recusa é gravada no
  log de uso da chave (`ApiKeyUsageLogService.record`)

#### Scenario: Assinatura vigente continua 200
- **WHEN** a mesma rota chega com `X-API-Key` de uma chave cujo dono tem assinatura `ACTIVE` sem `expiresAt` ou com
  `expiresAt` no futuro, e o plano tem `apiEnabled = true`
- **THEN** a resposta é 200

#### Scenario: Status diferente de `ACTIVE` continua 403
- **WHEN** a assinatura do dono da chave tem `status` diferente de `ACTIVE` (ex.: `CANCELED`)
- **THEN** a resposta é 403 com a mesma mensagem de plano, igual ao comportamento já coberto por
  `public-api.http.spec.ts` antes desta mudança

#### Scenario: A consulta da própria `ApiKey` não traz `Subscription`/`Plan`
- **WHEN** o `ApiKeyGuard` identifica a chave
- **THEN** o `select` do Prisma usado nessa consulta contém apenas campos da própria `ApiKey` (`id`, `userId`,
  `revokedAt`, `expiresAt`), sem nenhum campo aninhado de `user.subscription`
