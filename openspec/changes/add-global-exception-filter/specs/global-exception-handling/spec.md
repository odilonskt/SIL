## ADDED Requirements

### Requirement: Um filtro global traduz erros para HTTP de forma consistente
O backend SHALL registrar um único filtro de exceções global (`GlobalExceptionFilter`, via `APP_FILTER` em
`app.module.ts`) que SHALL mapear `PrismaClientKnownRequestError` com código `P2002` para HTTP 409, código `P2003`
para HTTP 400, e código `P2025` para HTTP 404. O corpo da resposta SHALL permanecer no formato `{ statusCode,
message }` já consumido pelo frontend, com uma mensagem fixa em português, e SHALL NOT incluir o texto original do
Prisma, nome de tabela, nome de constraint ou nome de coluna.

#### Scenario: Registro duplicado responde 409
- **WHEN** uma operação de escrita viola uma constraint `@unique` do Prisma (`P2002`)
- **THEN** a resposta é HTTP 409 com corpo `{ statusCode: 409, message: <mensagem fixa em português> }`, sem nome de
  constraint ou de coluna

#### Scenario: Referência inválida responde 400
- **WHEN** uma operação de escrita viola uma foreign key do Prisma (`P2003`) porque um campo do corpo referencia um
  registro que não existe
- **THEN** a resposta é HTTP 400 com corpo `{ statusCode: 400, message: <mensagem fixa em português> }`, sem nome de
  constraint ou de coluna

#### Scenario: Remoção com registros dependentes responde 409
- **WHEN** uma remoção viola uma foreign key do Prisma (`P2003`) porque há registros dependentes (ex.:
  `product.delete` com Feedback/AffiliateLink/CampaignProduct)
- **THEN** a resposta é HTTP 409 com mensagem de remoção bloqueada, não "registro relacionado não existe"

> Limitação: `error.meta` do Prisma 7 (driver adapter) não traz a operação, só `driverAdapterError` (tipo e
> constraint). A operação é lida do início da mensagem (`Invalid \`prisma.<model>.<op>()\` invocation`), só para
> classificar. Se não for reconhecida, responde 400 com mensagem neutra ("Operação inválida: há registros
> relacionados"). Não validado contra Postgres real (sem banco local).

#### Scenario: Registro não encontrado responde 404
- **WHEN** uma operação de leitura, atualização ou remoção não encontra o registro (`P2025`)
- **THEN** a resposta é HTTP 404 com corpo `{ statusCode: 404, message: <mensagem fixa em português> }`, sem o texto
  original do Prisma

### Requirement: Erros de domínio (`HttpException`) são preservados sem alteração
O filtro global SHALL repassar qualquer `HttpException` lançada pelo código de domínio (guards, services,
controllers) com o mesmo `status` e o mesmo corpo de resposta que ela já produz hoje, SHALL NOT reescrever a
mensagem de domínio e SHALL NOT alterar o status.

#### Scenario: HttpException de domínio não muda
- **WHEN** um service ou guard lança uma `HttpException` (ex.: `ForbiddenException`, `BadRequestException`,
  `NotFoundException`, `ConflictException`) com uma mensagem de domínio própria
- **THEN** a resposta mantém o mesmo status HTTP e o mesmo corpo (`statusCode` e `message`) que a aplicação produzia
  antes deste filtro existir

### Requirement: Erro desconhecido responde 500 genérico sem vazar detalhe
Qualquer erro não coberto pelos casos acima (erro de biblioteca, erro de rede, erro do Prisma com outro código,
exceção não tratada) SHALL responder HTTP 500 com uma mensagem genérica fixa, e a resposta SHALL NOT conter stack
trace, comando SQL, token, segredo, ou corpo de resposta de uma API externa.

#### Scenario: Erro de biblioteca com statusCode 4xx (ex.: Stripe 401/429) não é repassado
- **WHEN** uma biblioteca lança erro com `statusCode` 4xx sem `expose === true` (ex.: Stripe com chave inválida ou
  429)
- **THEN** a resposta é HTTP 500 genérico, sem o status nem a mensagem da API externa; só erro com `expose === true`
  (body-parser/http-errors: JSON inválido, payload grande) mantém o 4xx

#### Scenario: Erro desconhecido não vaza detalhe
- **WHEN** um erro não mapeado (não é `HttpException` nem `PrismaClientKnownRequestError` com código conhecido) é
  lançado durante o processamento de uma requisição
- **THEN** a resposta é HTTP 500 com corpo `{ statusCode: 500, message: "Erro interno do servidor" }` (ou mensagem
  genérica equivalente) e o corpo da resposta não contém stack trace, SQL, token, segredo ou corpo de resposta de
  API externa

### Requirement: O detalhe do erro é logado no servidor com id de requisição, sem dado sensível
O filtro global SHALL logar, no servidor, o detalhe completo do erro capturado (incluindo stack trace e, para erros
do Prisma, só a classe, o `code` e nomes de tabela/coluna, sem mensagem nem stack, que embutem os valores da consulta) junto de um id de requisição (reaproveitando o header `x-request-id` quando
presente, ou gerando um novo). O log SHALL NOT incluir o header `Authorization`, cookies, senha, token, segredo ou
outro dado pessoal do corpo da requisição.

#### Scenario: Log contém id de requisição e detalhe, sem segredo
- **WHEN** o filtro global captura um erro durante uma requisição cujo corpo ou headers contêm um valor sintético de
  senha, token ou dado pessoal
- **THEN** a entrada de log correspondente contém um id de requisição e o detalhe do erro (mensagem, e para erros do
  Prisma também o código), e não contém o valor sintético de senha, token, `Authorization` ou dado pessoal usado no
  teste

### Requirement: Nenhum try/catch novo nos controllers duplica a tradução do filtro
As rotas corrigidas por este filtro SHALL NOT ganhar try/catch novo em controller fazendo a mesma tradução de
`PrismaClientKnownRequestError` para HTTP que o filtro global já faz. Try/catch existentes que já traduziam esse
tipo de erro localmente antes deste filtro SHALL ser listados explicitamente na proposta/PR desta change.

#### Scenario: Nenhum controller ganha try/catch de tradução de erro Prisma
- **WHEN** o diff desta change é revisado
- **THEN** nenhum controller novo ou alterado contém um `try/catch` que capture `PrismaClientKnownRequestError` (ou
  verifique `error.code === 'P2002'`/`'P2003'`/`'P2025'`) para montar uma resposta HTTP equivalente à do filtro
  global

### Requirement: As 6 rotas do levantamento da issue #86 passam a responder o status correto
Cada uma das rotas abaixo, que hoje responde HTTP 500 para uma entrada de cliente previsível, SHALL responder o
status HTTP mapeado pelo filtro global em vez de 500.

#### Scenario: PUT /products/:id com id inexistente responde 404
- **WHEN** um admin autenticado faz `PUT /api/v1/products/:id` com um `:id` sintático válido mas que não existe no
  banco
- **THEN** a resposta é HTTP 404 (hoje é 500 — `products.service.ts`, método `update`)

#### Scenario: POST /products com categoryId inexistente responde 400
- **WHEN** um admin autenticado faz `POST /api/v1/products` com um `categoryId` com formato de UUID válido mas que
  não existe no banco
- **THEN** a resposta é HTTP 400 (hoje é 500 — `products.service.ts`, método `create`, FK `Product.categoryId`)

#### Scenario: PUT /products/:id com categoryId inexistente responde 400
- **WHEN** um admin autenticado faz `PUT /api/v1/products/:id` (produto existente) com um `categoryId` com formato de
  UUID válido mas que não existe no banco
- **THEN** a resposta é HTTP 400 (hoje é 500 — `products.service.ts`, método `update`, FK `Product.categoryId`)

#### Scenario: PUT /categories/:id com nome já usado por outra categoria responde 409
- **WHEN** um admin autenticado faz `PUT /api/v1/categories/:id` com `name` igual ao de outra categoria já existente
- **THEN** a resposta é HTTP 409 (hoje é 500 — `categories.service.ts`, método `update`, constraint
  `Category.name` única)

#### Scenario: POST /affiliate-links com productId inexistente responde 400
- **WHEN** um usuário autenticado faz `POST /api/v1/affiliate-links` com um `productId` com formato de UUID válido
  mas que não existe no banco
- **THEN** a resposta é HTTP 400 (hoje é 500 — `affiliate-links.service.ts`, método `create`, FK
  `AffiliateLink.productId`)

#### Scenario: PATCH /status/incidents/:id/resolve com id inexistente responde 404
- **WHEN** um admin autenticado faz `PATCH /api/v1/status/incidents/:id/resolve` com um `:id` sintático válido mas
  que não existe no banco
- **THEN** a resposta é HTTP 404 (hoje é 500 — `status-subscription.service.ts`, método `resolveIncident`)

#### Scenario: Duas curtidas simultâneas do mesmo usuário no mesmo feedback não derrubam a segunda com 500
- **WHEN** duas requisições `POST /api/v1/feedback/:id/like` do mesmo usuário autenticado para o mesmo `:id` de
  feedback chegam simultaneamente e ambas passam pela checagem de "já curtiu?" antes de qualquer uma criar o
  registro
- **THEN** nenhuma das duas respostas é HTTP 500; a que perder a corrida responde HTTP 409 (hoje é 500 —
  `feedback.service.ts`, método `toggleLike`, constraint `FeedbackLike(userId, feedbackId)` única)
