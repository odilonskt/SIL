## ADDED Requirements

### Requirement: Filtro global único de exceções
A API SHALL ter um único filtro de exceções global (`@Catch()` sem argumento), registrado por `APP_FILTER` em `app.module.ts`, que trata toda exceção lançada em contexto HTTP. Controllers SHALL NOT ganhar `try/catch` para traduzir o mesmo erro. Exceções fora de contexto HTTP (processadores BullMQ, polling do Telegram) SHALL NOT passar pelo filtro.

#### Scenario: Filtro registrado na aplicação
- **WHEN** um módulo de teste importa o `AppModule` (ou um módulo com o mesmo provider) e uma rota lança qualquer erro
- **THEN** a resposta vem do filtro global (o teste prova com um erro `P2002`, que sem filtro responde 500)
- **AND** `grep -rn "APP_FILTER" packages/backend/src --include=*.ts` fora de `*.spec.ts` mostra exatamente um registro, em `app.module.ts`

#### Scenario: Controllers sem try/catch novo
- **WHEN** se busca `catch` em `packages/backend/src/**/*.controller.ts`
- **THEN** não há nenhuma ocorrência (estado de hoje, mantido)

#### Scenario: Contexto não HTTP não é afetado
- **WHEN** o filtro recebe um `ArgumentsHost` cujo `getType()` não é `'http'`
- **THEN** ele não escreve resposta HTTP e delega ao comportamento padrão do Nest (sem lançar de dentro do filtro)

### Requirement: HttpException preservada
Para toda `HttpException`, o filtro SHALL responder com o mesmo status (`getStatus()`) e o mesmo corpo que o Nest responderia sem filtro, sem reescrever nem acrescentar campos ao corpo. Isso inclui 400, 401, 403, 404, 409 e 429, a lista de mensagens do `ValidationPipe` e o erro do `ThrottlerGuard`. Quando `getResponse()` é uma string (`ThrottlerException`), o corpo SHALL ser o `{ statusCode, message }` em que o Nest a embrulha, não a string crua.

#### Scenario: Status de domínio inalterados
- **WHEN** uma rota lança `BadRequestException`, `UnauthorizedException`, `ForbiddenException`, `NotFoundException`, `ConflictException` e `ThrottlerException`, uma por vez, com mensagens sintéticas
- **THEN** os status são 400, 401, 403, 404, 409 e 429 e, nas cinco exceções nativas, cada corpo é igual (`toEqual`) a `exception.getResponse()`
- **AND** o corpo do 429 é `{ statusCode: 429, message }`, com `message` igual à string de `ThrottlerException.getResponse()`, e é idêntico (`toEqual`) ao que o Nest devolve na mesma rota sem o filtro registrado

#### Scenario: Lista de mensagens do ValidationPipe intacta
- **WHEN** um `POST` com corpo inválido atinge uma rota com o `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`)
- **THEN** o status é 400 e `message` é um array com todas as mensagens de validação, o mesmo que o teste obtém sem o filtro registrado

#### Scenario: 404 de recurso de outro usuário e regras do #221 não mudam
- **WHEN** `updateOwned`/`deleteOwned` (`shared/prisma/owned-write.ts`) lançam `NotFoundException('Recurso não encontrado')` para recurso inexistente ou de outro usuário, e uma regra de papel lança `ForbiddenException` ou `ConflictException`
- **THEN** o status e o corpo são os mesmos da exceção, e um recurso de outro usuário continua indistinguível de um inexistente

#### Scenario: Webhooks mantêm o status atual
- **WHEN** a verificação de assinatura falha em `payments.service.ts` (`UnauthorizedException`), em `payments.controller.ts` (faltam parâmetros, `BadRequestException`), em `discord-bot.controller.ts` ou em `telegram-bot.controller.ts` (`ForbiddenException`)
- **THEN** as respostas continuam 401, 400, 403 e 403, respectivamente

### Requirement: Erros conhecidos do Prisma viram status HTTP sem o texto do Prisma
O filtro SHALL traduzir `PrismaClientKnownRequestError` de código `P2002` para 409, `P2025` para 404 e `P2003` para 409, com mensagem fixa em pt-BR e corpo no formato das exceções nativas do Nest (`{ statusCode, message, error }`). O corpo SHALL NOT conter mensagem original, modelo, colunas, `meta`, SQL nem valores. Outros códigos e erros do Prisma SHALL seguir como erro desconhecido (500).

#### Scenario: Registro duplicado
- **WHEN** uma rota lança `PrismaClientKnownRequestError` de código `P2002` com mensagem e `meta.target` sintéticos
- **THEN** a resposta é 409 e o corpo, serializado, não contém a mensagem do Prisma, o `target` nem a palavra `Prisma`

#### Scenario: Registro inexistente
- **WHEN** uma rota lança `PrismaClientKnownRequestError` de código `P2025`
- **THEN** a resposta é 404 com a mesma mensagem fixa de `owned-write.ts` (`Recurso não encontrado`) e sem o texto do Prisma

#### Scenario: Violação de chave estrangeira
- **WHEN** uma rota lança `PrismaClientKnownRequestError` de código `P2003` (corrida entre a checagem e o `delete` em `categories.service.ts`)
- **THEN** a resposta é 409 com mensagem fixa e sem o texto do Prisma

#### Scenario: Código do Prisma fora da lista continua 500
- **WHEN** uma rota lança `PrismaClientKnownRequestError` de código `P2014` (ou `P1001`)
- **THEN** a resposta é o 500 genérico do requisito seguinte

#### Scenario: O service que já trata o erro continua mandando
- **WHEN** `CampaignsService` captura `P2002` com `jobId` (`campaigns.service.ts:222`) e devolve o registro existente
- **THEN** a resposta é a de sucesso do service e o filtro não é acionado

#### Scenario: Comportamento padrão do Nest registrado antes do filtro (a confirmar)
- **WHEN** o teste de baseline lança `PrismaClientKnownRequestError` `P2002` num módulo de teste sem o filtro
- **THEN** a resposta é 500 (e o teste falha depois que o filtro é registrado, sendo substituído pelo cenário "Registro duplicado")

### Requirement: Erro desconhecido vira 500 genérico sem vazamento
Para qualquer exceção que não seja `HttpException` nem erro conhecido do Prisma (`Error` cru, `TypeError`, erro de driver, erro de HTTP client, valor não `Error` lançado), o filtro SHALL responder 500 com corpo exatamente `{ statusCode: 500, message: <mensagem fixa> }`. O corpo SHALL NOT conter stack, trecho de SQL, token, segredo, nome de classe do erro, nem corpo ou cabeçalho de resposta de API externa.

#### Scenario: Erro cru com segredo na mensagem
- **WHEN** uma rota lança `new Error('falha com Bearer eyJ.sintetico.token e SELECT * FROM "User"')`
- **THEN** a resposta é 500, as chaves do corpo são exatamente `statusCode` e `message`, e o corpo serializado não contém `Bearer`, `eyJ`, `SELECT` nem `at ` (stack)

#### Scenario: Erro de API externa
- **WHEN** uma rota lança um erro (estilo axios) cujo `response.data` e `config.headers.Authorization` carregam valores sintéticos
- **THEN** a resposta é 500 com a mensagem fixa e nenhum desses valores aparece no corpo

#### Scenario: Valor lançado que não é Error
- **WHEN** uma rota faz `throw 'texto solto'` ou `throw { secret: 'x' }`
- **THEN** a resposta é 500 com a mensagem fixa e o filtro não lança outra exceção

### Requirement: Id de requisição gerado no servidor
O filtro SHALL gerar um UUID por resposta de erro, devolvê-lo no cabeçalho `X-Request-Id`, e SHALL NOT aceitá-lo do cabeçalho `x-request-id` de entrada nem colocá-lo no corpo.

#### Scenario: Id gerado no servidor
- **WHEN** a requisição chega com `x-request-id: valor-do-cliente` (como o webhook do Mercado Pago)
- **THEN** o `X-Request-Id` da resposta é um UUID gerado pelo servidor, diferente de `valor-do-cliente`, e o corpo não tem campo de id

### Requirement: Detalhe no log do servidor
Para erro desconhecido, erro do Prisma traduzido e `HttpException` com status >= 500, o filtro SHALL registrar uma linha de log com o id da requisição, método, rota (template, sem query string nem valor de parâmetro; sem rota resolvida, só o método), status, classe e código do erro, mensagem e stack. `HttpException` com status < 500 SHALL NOT ser logada.

#### Scenario: Rota com segredo no caminho
- **WHEN** o erro ocorre numa rota com parâmetro de caminho e query string sintéticos (`/x/:token?code=abc`)
- **THEN** o log traz o template da rota (`/x/:token`) e não traz o valor do parâmetro nem `code=abc`

#### Scenario: Erro do cliente não polui o log
- **WHEN** uma rota lança `NotFoundException` ou `BadRequestException`
- **THEN** o `Logger` não é chamado, e a resposta continua igual à de hoje

#### Scenario: Erro do Prisma traduzido também é logado
- **WHEN** uma rota lança `P2002` com `meta` sintético
- **THEN** a resposta é 409 sem o texto do Prisma e o `Logger` é chamado uma vez com o id e o código `P2002`

### Requirement: Log sem segredo nem dado pessoal
O log do filtro SHALL passar mensagem e stack por redação de `Bearer <token>`, JWT, e-mail e pares `token|secret|password|authorization|api_key=valor`, e SHALL NOT incluir corpo, cabeçalhos, query, cookies, IP nem objetos do erro (`config`, `request`, `response`).

#### Scenario: Log com id e sem segredo
- **WHEN** uma rota lança `Error` com mensagem contendo um JWT sintético, `password=hunter2-sintetico` e um e-mail sintético, em requisição com cabeçalho `Authorization` e corpo com os mesmos valores
- **THEN** o `Logger` é chamado uma vez; o texto contém o id da resposta (`X-Request-Id`) e a rota, e não contém o JWT, `hunter2-sintetico`, o corpo, o cabeçalho nem o IP da requisição

### Requirement: Contrato do corpo de erro para o frontend
O corpo de toda resposta de erro SHALL manter `message` como `string` ou `string[]` (contrato lido por `packages/frontend/src/lib/errors.ts`) e `statusCode` numérico, sem campos novos e sem mudança de tipo. O frontend SHALL NOT precisar de alteração.

#### Scenario: Corpo compatível com getApiErrorMessage
- **WHEN** as respostas dos cenários acima (409 e 404 do Prisma, 500 genérico, 400 do `ValidationPipe`) são passadas a `getApiErrorMessage(error, 'fallback')`
- **THEN** cada uma devolve uma string não vazia que não é o `fallback` e não contém texto do Prisma, e o `ValidationPipe` devolve o primeiro item da lista

#### Scenario: Sem campo novo no corpo
- **WHEN** uma resposta de erro tratada pelo filtro é serializada
- **THEN** as chaves são subconjunto de `statusCode`, `message` e `error` (esta só nas exceções nativas e nos erros do Prisma traduzidos)
