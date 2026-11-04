# Design

## D1. Provider em vez de `useQuery`

`@tanstack/react-query` v5 está instalado, mas não há `QueryClientProvider` em lugar nenhum de `src/` (conferido com
`grep -rn QueryClientProvider src`). Usar `useQuery` exigiria um provider global novo em `layout.tsx` (arquivo já
modificado na branch) e decidir `staleTime`/cache para o app inteiro. Escolha: `AnalyticsProvider` (contexto React) montado
só em `dashboard/page.tsx`, com o mesmo `Promise.all` e o mesmo intervalo de 30 s que o hook tem hoje. `useAnalytics()`
mantém o nome e o formato de retorno (`stats`, `clicksByMarketplace`, `topProducts`, `isLoading`, `error`, `refetch`) e só
deixa de ter estado próprio. Fora do provider, `useAnalytics` lança um erro claro (impede voltar a montar várias instâncias
sem perceber). A migração para react-query fica para a issue #142 (camada de dados única do app).

Borda a testar: `isLoading` só é `true` na primeira carga e no retry; o refresh periódico não volta a mostrar esqueleto
(hoje o estado volta a `isLoading: true` a cada 30 s).

## D2. Limite de requisições (throttler)

`app.module.ts` registra `default` (120/min) e `api-key` (60/min), ambos conferidos em toda rota pelo `ThrottlerGuard`
global, com storage Redis. O teto efetivo das rotas de usuário é o menor (60/min). A chave do `@nestjs/throttler` inclui
controller e handler, então o limite vale por rota (o backend confirma na tarefa 1.5). Hoje 3 instâncias geram 6 chamadas
por minuto por rota; depois, 2. O dashboard fica longe do teto e nenhum `@Throttle`/`@SkipThrottle` é alterado.

## D3. Top produtos: agregação

O corte `take` não pode ficar no `groupBy` por link. Algoritmo: `affiliateLinkClick.groupBy` por `affiliateLinkId` com
`where: { affiliateLink: { userId } }` (mesmo padrão de `getUserClicksByMarketplace`); `affiliateLink.findMany` dos links do
dono (`where: { id: { in }, userId }`) para obter o `productId`; soma em `Map<productId, total>` ignorando link sem
`productId`; ordena por total decrescente (empate: `productId`, para ordem estável); corta em `limit` (padrão 10); busca os
nomes com `product.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })`. `Product` não tem `userId`:
o escopo vem dos links do dono, e só ids de produtos desses links são consultados. Produto ausente no `findMany` não derruba a
resposta (linha omitida). Sem N+1.

## D4. Bloco de automação e a guarda de minimalismo

`minimal-ui-source.test.ts` exige que `dashboard/page.tsx` não contenha `AutomationPipelineDiagram` (entre outros) e limita
magicui a 1 módulo nos arquivos de `overviewFiles`/`shellFiles`. O diagrama usa `AnimatedBeam` (magicui) e foi removido da
visão geral pela decisão D8 de `redesign-site-shadcn-style`. Escolha: componente novo `AutomationSummary`, só com `Card`,
números e lista, sem magicui, gradiente, sombra nem cor numerada. A guarda não é editada e deve passar sem mudança. O
`automation-pipeline-diagram.tsx` existente não é tocado (a página `/automations` ou outra tela pode continuar a usá-lo).

## D5. Plano sem a feature

`GET /automation/pipeline-summary` não tem `PlanFeatureGuard` (devolve zeros a quem nunca usou). `GET /automation/posts` tem
`@UseGuards(PlanFeatureGuard)`, que consulta `PlanAccessService.hasApiAccess` e lança `ForbiddenException` (403) sem
assinatura válida de plano com `apiEnabled`. No frontend: 403 em posts = estado "plano" (texto informativo e link para
`/settings/billing`, sem retry e sem `role="alert"`); outro erro = `LoadError` com retry; `[]` = vazio. A autorização
continua só no servidor. Os posts devolvem `id, message, imageUrl, status, createdAt, targets[{status, sentAt, errorMessage,
connection{platform,label}}]`, ordenados por `createdAt` desc; `scheduledAt` não é devolvido, então a lista se chama
"Posts recentes" e não promete horário.

## D6. Atividade: validação

DTO com `@IsOptional() @Type(() => Number) @IsInt() @Min(1)` para `page` e `@Max(50)` para `limit`, no padrão de
`users/dto/find-users-query.dto.ts`. O `ValidationPipe` global (`whitelist`, `transform`, `forbidNonWhitelisted` em `main.ts`)
devolve 400, inclusive para parâmetro desconhecido. O service mantém `Math.min/Math.max` como defesa em profundidade e passa a
descartar valor não finito/fracionário. Os `it.failing` de `activity.pagination.qa.spec.ts` chamavam o service com
`NaN`/`1.5`: passam a ser testes normais do DTO com `ValidationPipe` (400) e do service (nunca `NaN`/fração ao Prisma).

Conferência da tarefa 1.5 (leitura, sem mudar config): `ThrottlerGuard.generateKey` (`@nestjs/throttler`) monta a chave com
`${classe}-${handler}-${nome do throttler}-${tracker}` (sha256), então o contador é por rota e por throttler. Nenhum
`@Throttle`/`@SkipThrottle` foi alterado em `activity`; `PublicAnalyticsController` mantém o seu `@Throttle({ 'api-key' })`.

`GET /automation/posts` (revisão): aceita `limit` opcional (inteiro 1 a 50, padrão 50, mais recentes primeiro) e `status` via
`ListSalesPostsQueryDto`; sem `limit` o teto padrão de 50 substitui o "ilimitado". Consumidores conferidos (grep em frontend e
mcp): `pending-posts-section.tsx` (`status=DRAFT`, sem limit) e o dashboard; nenhum precisa de mais de 50. `PlanFeatureGuard` intacto.
