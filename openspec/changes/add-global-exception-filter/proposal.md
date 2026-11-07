## Why

Hoje nenhum filtro de exceções está registrado no backend: `grep -rnE "useGlobalFilters|APP_FILTER|@Catch\(" packages/backend/src`
não retorna nada, e `packages/backend/src/main.ts` só registra `ValidationPipe`, `helmet`, `cookieParser` e CORS. Um
erro do Prisma que ninguém capturou vira o 500 padrão do Nest, inclusive para entradas comuns de cliente (registro
duplicado, registro inexistente, referência inválida), não só falhas de infra. Cada módulo que já pensou nisso
resolveu do seu jeito (ver "Try/catch existentes" abaixo), então o mesmo tipo de erro responde diferente dependendo da
rota.

As issues #224 e #86 descrevem o mesmo problema por dois ângulos (critérios de aceite e casos reais, respectivamente)
e já foram confirmadas nesta leitura:

- `packages/backend/src/modules/products/products.service.ts`, `update()` (**linhas 214-229**, não 206-209 como a
  issue #86 registrou — o arquivo mudou desde então): `prisma.product.update()` direto, sem checar existência antes.
  `PUT /products/:id` com id inexistente responde 500 (seria `P2025`).
- `packages/backend/src/modules/products/products.service.ts`, `create()` (linhas 45-71) e `update()` (214-229):
  `categoryId` só é validado como UUID em `create-product.dto.ts:14` (`@IsUUID()`), não como referência existente.
  `category` tem FK para `Category` (`schema.prisma:98`). Um `categoryId` com UUID válido mas inexistente viola a FK
  (`P2003`) e responde 500.
- `packages/backend/src/modules/categories/categories.service.ts`, `update()` (**linhas 52-60**, confere com a issue):
  já chama `assertExists()` antes do update (404 correto se o id não existir), mas — diferente de `create()`
  (linhas 16-24) — não repete a checagem de nome duplicado. `Category.name` é `@unique` (`schema.prisma`); um `name`
  repetido estoura `P2002` sem catch e responde 500. (`create()` também tem uma janela de corrida entre o
  `findUnique` e o `create`, mencionada na própria issue #86 — ou seja, um pré-check nunca elimina sozinho a
  necessidade do filtro.)
- `packages/backend/src/modules/affiliate-links/affiliate-links.service.ts`, `create()` (linhas 41-71, o
  `prisma.affiliateLink.create` em si nas linhas 58-68; a issue citou a linha 45): `productId` só é validado como UUID
  em `create-affiliate-link.dto.ts` (`@IsUUID()`), não como referência existente. FK `AffiliateLink.productId` →
  `Product`. Um `productId` com UUID válido mas inexistente viola `P2003` e responde 500.
- `packages/backend/src/modules/health/status-subscription.service.ts`, `resolveIncident()` (**linhas 124-137**, não
  linha 68 como a issue #86 registrou — o arquivo cresceu bastante desde então, a linha 68 hoje cai dentro de
  `subscribe()`): `prisma.statusIncident.update()` direto, sem checar existência. `PATCH
  /status/incidents/:id/resolve` com id inexistente responde 500 (seria `P2025`).
- `packages/backend/src/modules/feedback/feedback.service.ts`, `toggleLike()` (linhas 110-132, `findUnique` em 119 e
  `create` em 127 — bate com a issue): corrida clássica entre ler e criar; `FeedbackLike` tem
  `@@unique([userId, feedbackId])` (`schema.prisma:144`). Duas requisições simultâneas de curtida do mesmo
  usuário/feedback podem ambas passar pelo `findUnique` antes de qualquer `create`, e a perdedora estoura `P2002` sem
  catch, respondendo 500.

**Discrepância relevante encontrada:** a issue #86 cita "`campaigns.service.ts:27` trata `P2002` localmente" como o
único try/catch existente. Na leitura atual, `isUniqueConstraintViolation()` está definida nas linhas 35-42 e é usada
na linha 282, dentro de `CampaignsService` — mas não é uma tradução de "registro duplicado" para o cliente: é lógica
de **retomada idempotente** de um `SalesPost` quando um job do BullMQ é reexecutado (o `jobId` já existe, então a
segunda tentativa busca o post já criado pela primeira em vez de falhar). Remover esse catch ou redirecioná-lo para o
filtro global quebraria esse comportamento (a retentativa passaria a receber 409 em vez de retomar). Decisão: este
try/catch **fica como está**, fora do escopo desta change — ver "Try/catch existentes" no Impact.

Também existe um catch de `P2002` em `status-subscription.service.ts:56-60` (`subscribe()`): decide silenciosamente
não reenviar e-mail de confirmação quando o endereço já existe, para não revelar o estado do e-mail por tempo de
resposta/corpo. Também é lógica de negócio (anti-enumeração), não tradução de erro para o cliente, e também fica como
está.

## What Changes

- Criar um filtro global único, `GlobalExceptionFilter`
  (`packages/backend/src/modules/shared/filters/global-exception.filter.ts`), registrado via `APP_FILTER` em
  `app.module.ts`, que:
  - Preserva `HttpException` como está (mesmo `status` e mesmo corpo retornado por `getResponse()`), **sem
    reescrever** mensagens de domínio dos módulos.
  - Mapeia `PrismaClientKnownRequestError` (`Prisma.PrismaClientKnownRequestError`, importado do client gerado) por
    código: `P2002` → 409, `P2003` → 400 (decisão registrada em `design.md`), `P2025` → 404. Corpo fixo e genérico em
    português (`{ statusCode, message }`), sem nome de tabela/constraint/coluna do Prisma.
  - Qualquer outro erro (Prisma com outro código, erro de biblioteca, erro não tratado) → 500 genérico, corpo fixo
    `{ statusCode: 500, message: "Erro interno do servidor" }`, sem stack, SQL, token ou corpo de resposta de API
    externa.
  - Loga o detalhe completo no servidor (via `Logger`) com um id de requisição (`x-request-id` do request, ou gerado
    com `randomUUID()` se ausente — **não existe hoje nenhum middleware de correlation id global**, ver
    `design.md`), método, rota e, para erros desconhecidos, mensagem/stack; **nunca** loga `Authorization`, cookies,
    corpo bruto da requisição, senha ou outro dado pessoal.
  - Não altera o formato de resposta que o frontend já consome (`{ statusCode, message }`).
- Nenhuma rota recebe try/catch novo para esta mesma tradução de erro (isso inclui as 6 rotas do #86): o filtro global
  cobre os 6 casos sem exigir checagem de existência adicional nos serviços (ver `design.md`, decisão sobre
  pré-checagens vs. filtro). Os dois try/catch de negócio já existentes (`campaigns.service.ts` linha 282,
  `status-subscription.service.ts` linhas 56-60) continuam e são listados aqui e na PR, conforme pedido pelo
  critério de aceite da #224.
- Fora de escopo: reescrever mensagens de domínio dos módulos; mudar o formato de resposta de erro; qualquer
  pré-checagem de existência (`findFirst` antes de `update`) nas rotas do #86 — decisão explícita de não adicionar,
  ver `design.md`; a issue de `DELETE /products/:id` citada como relacionada na #86 (usa o mesmo mecanismo, mas não é
  reproduzida aqui); #221 (códigos 404/403 por papel), que não deve mudar.

## Capabilities

### New Capabilities
- `global-exception-handling`: um filtro global traduz `PrismaClientKnownRequestError` e erros desconhecidos para
  respostas HTTP previsíveis e seguras, preservando `HttpException` de domínio.

### Modified Capabilities
<!-- nenhuma: openspec/specs/ não tem capability de tratamento de erros -->

## Impact

- Novo arquivo: `packages/backend/src/modules/shared/filters/global-exception.filter.ts` (+ spec de teste ao lado,
  padrão do repo: `global-exception.filter.spec.ts`).
- `packages/backend/src/app.module.ts`: novo provider `{ provide: APP_FILTER, useClass: GlobalExceptionFilter }` no
  array `providers` (mesmo padrão já usado para `APP_GUARD`).
- Testes e2e novos/alterados para as 6 rotas do #86 (ver `tasks.md`): `products` (`update`), `categories`
  (`update`), `affiliate-links` (`create`), `health`/`status-subscription` (`resolveIncident`), `feedback`
  (`toggleLike`).
- Try/catch existentes que fazem tradução de erro e **não são tocados** por esta change (listar na PR, conforme
  critério de aceite da #224):
  - `packages/backend/src/modules/campaigns/campaigns.service.ts:35-42,282` — retomada idempotente de `SalesPost`
    por `jobId` duplicado (lógica de negócio, não tradução de erro HTTP).
  - `packages/backend/src/modules/health/status-subscription.service.ts:56-60` — anti-enumeração ao reenviar
    confirmação de e-mail (lógica de negócio, não tradução de erro HTTP).
- Sem migração de banco, sem variável de ambiente nova, sem mudança de contrato de API para o frontend (`{
  statusCode, message }` preservado).
