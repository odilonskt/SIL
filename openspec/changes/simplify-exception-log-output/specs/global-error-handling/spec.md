## ADDED Requirements

### Requirement: Mensagem no log só para erro da própria aplicação
O log do filtro SHALL incluir a mensagem do erro apenas quando a exceção original lançada é `instanceof HttpException`; para qualquer outro valor (erro de biblioteca, erro nativo do JS, erro do Prisma, string, objeto, `null`) SHALL NOT incluir a mensagem nem a representação do valor. A classificação SHALL usar a exceção original, não a `HttpException` que o filtro constrói a partir do Prisma, e SHALL NOT depender do texto da mensagem.

#### Scenario: Erro de biblioteca não tem a mensagem no log
- **WHEN** uma rota lança `new Error('falha com postgresql://app:SEKRET-sintetico@postgres:5432/db')`
- **THEN** a resposta é o 500 genérico e o `Logger` é chamado uma vez com o id, o método, a rota, `500` e `Error`
- **AND** o texto logado (linha e stack) não contém `SEKRET-sintetico`, `postgresql` nem `postgres:5432`

#### Scenario: Erro nativo do JS também é tratado como terceiro
- **WHEN** uma rota lança o `SyntaxError` real de `JSON.parse('hello world sintetico')`
- **THEN** o log contém `SyntaxError` e não contém `hello`, `sintetico` nem `is not valid JSON`

#### Scenario: Prisma traduzido não registra a mensagem do Prisma
- **WHEN** uma rota lança `PrismaClientKnownRequestError` `P2002` com mensagem e `meta.target` sintéticos
- **THEN** a resposta é 409 e o log contém o id, `409`, `PrismaClientKnownRequestError` e `P2002`
- **AND** o log não contém a mensagem do Prisma, o `meta.target`, `SELECT` nem a palavra `Invalid`

#### Scenario: Valor lançado que não é Error
- **WHEN** uma rota lança `'texto-solto-sintetico'` ou `{ secret: 'SEKRET-sintetico' }`
- **THEN** o log contém o id e o tipo (`string` ou `object`), e não contém `texto-solto-sintetico` nem `SEKRET-sintetico`

#### Scenario: HttpException 5xx registra a mensagem
- **WHEN** uma rota lança `new ServiceUnavailableException('MERCADOPAGO_ACCESS_TOKEN não configurado')`
- **THEN** o log contém `ServiceUnavailableException`, `503` e `MERCADOPAGO_ACCESS_TOKEN não configurado`

#### Scenario: Classificação sem depender do texto
- **WHEN** um `Error` de terceiro tem a mensagem `'ServiceUnavailableException: tudo certo'` e uma `ServiceUnavailableException` tem a mesma mensagem
- **THEN** só o log da `HttpException` contém `tudo certo`

### Requirement: Stack do log sem a mensagem
O log do filtro SHALL registrar a stack apenas como as linhas de frame (`^\s+at `), depois de remover a mensagem do erro da stack (primeira ocorrência, por busca de texto e sem montar regex a partir da mensagem). Se a mensagem do erro é não vazia e não aparece na stack, ou se a exceção não é `Error` ou não tem `stack` textual, o filtro SHALL NOT registrar stack. O resultado SHALL passar por `redactSensitive`. O log SHALL NOT incluir `cause`.

#### Scenario: Stack sem a primeira linha com a mensagem
- **WHEN** uma rota lança `new Error('SEKRET-sintetico')`
- **THEN** o segundo argumento do `Logger.error` é uma string cujas linhas começam todas com espaço e `at `
- **AND** não contém `SEKRET-sintetico` nem `Error:`

#### Scenario: Mensagem com quebra de linha que imita frame
- **WHEN** uma rota lança `new Error('x\n    at SEKRET-sintetico (arquivo.js:1:1)')`
- **THEN** o log, linha e stack, não contém `SEKRET-sintetico`

#### Scenario: Mensagem alterada depois da criação
- **WHEN** uma rota lança um `Error` criado com a mensagem `SEKRET-antigo` e cuja propriedade `message` foi trocada por `outra-sintetica` antes do `throw`
- **THEN** o `Logger.error` é chamado com a linha e sem stack (segundo argumento ausente ou `undefined`), e o log não contém `SEKRET-antigo` nem `outra-sintetica`

#### Scenario: Cause não é logado
- **WHEN** uma rota lança `new Error('x', { cause: new Error('SEKRET-sintetico') })`
- **THEN** o log não contém `SEKRET-sintetico`

#### Scenario: Mensagem de 1M de caracteres de terceiro
- **WHEN** uma rota lança `new Error('SEKRET-sintetico'.repeat(66_667))` (cerca de 1M de caracteres)
- **THEN** o filtro termina em menos de 1000 ms e o log não contém `SEKRET-sintetico`

## MODIFIED Requirements

### Requirement: Detalhe no log do servidor
Para erro desconhecido, erro do Prisma traduzido e `HttpException` com status >= 500, o filtro SHALL registrar uma linha de log com o id da requisição, método, rota (template, sem query string nem valor de parâmetro; sem rota resolvida, só o método), status e classe do erro (`constructor.name`, com `name` e depois `Error` como alternativas; para valor que não é `Error`, o resultado de `typeof`). O filtro SHALL acrescentar o código do erro apenas quando `code` é string que casa `^[\w.-]{1,64}$`, e a mensagem apenas conforme o requisito "Mensagem no log só para erro da própria aplicação". A stack segue o requisito "Stack do log sem a mensagem". O nível do log SHALL continuar `error`. `HttpException` com status < 500 SHALL NOT ser logada.

#### Scenario: Rota com segredo no caminho
- **WHEN** o erro ocorre numa rota com parâmetro de caminho e query string sintéticos (`/x/:token?code=abc`)
- **THEN** o log traz o template da rota (`/x/:token`) e não traz o valor do parâmetro nem `code=abc`

#### Scenario: Erro do cliente não polui o log
- **WHEN** uma rota lança `NotFoundException` ou `BadRequestException`
- **THEN** o `Logger` não é chamado, e a resposta continua igual à de hoje

#### Scenario: Erro do Prisma traduzido também é logado
- **WHEN** uma rota lança `P2002` com `meta` sintético
- **THEN** a resposta é 409 sem o texto do Prisma e o `Logger.error` é chamado uma vez com o id e o código `P2002`

#### Scenario: Erro de terceiro continua diagnosticável
- **WHEN** uma rota lança um `Error` de classe `ConnectTimeoutError` com `code` `'ECONNREFUSED'` e mensagem sintética, em `GET /t/boom`
- **THEN** o log contém o id da resposta, `GET`, `/t/boom`, `500`, `ConnectTimeoutError` e `ECONNREFUSED`

#### Scenario: Código fora do formato é omitido
- **WHEN** o erro tem `code` igual a `'falha: SEKRET-sintetico com espaço'`
- **THEN** o log não contém `SEKRET-sintetico` e a linha não traz código

#### Scenario: Nível do log inalterado
- **WHEN** o filtro registra um erro 5xx ou um Prisma traduzido
- **THEN** o `Logger.error` é chamado, e `Logger.warn` não é

### Requirement: Log sem segredo nem dado pessoal
O log do filtro SHALL NOT incluir corpo, cabeçalhos, query, cookies, IP, `cause` nem objetos do erro (`config`, `request`, `response`, `meta`). A barreira principal é não registrar a mensagem de erro que não é da própria aplicação; a mensagem de `HttpException` e a stack SHALL passar por `redactSensitive` (`Bearer <token>`, JWT, e-mail e pares `token|secret|password|authorization|api_key=valor`) como segunda camada, que SHALL continuar exportada e com o comportamento e o desempenho atuais.

#### Scenario: Log com id e sem segredo
- **WHEN** uma rota lança `Error` com mensagem contendo um JWT sintético, `password=hunter2-sintetico` e um e-mail sintético, em requisição com cabeçalho `Authorization` e corpo com os mesmos valores
- **THEN** o `Logger` é chamado uma vez; o texto contém o id da resposta (`X-Request-Id`), a rota e `Error`, e não contém o JWT, `hunter2-sintetico`, o e-mail, o corpo, o cabeçalho nem o IP da requisição

#### Scenario: Segunda camada age no texto de HttpException
- **WHEN** uma rota lança `new InternalServerErrorException('falha password=hunter2-sintetico e Bearer abc.def-sintetico')`
- **THEN** o log contém `[redacted]` e não contém `hunter2-sintetico` nem `abc.def-sintetico`

#### Scenario: Formatos que escapavam da regex não chegam ao log de terceiro
- **WHEN** uma rota lança, um por vez, `new Error(texto)` com `texto` igual a cada um destes: `postgresql://app:SEKRET-sintetico@postgres:5432/db`, `Cookie: sid=SEKRET-sintetico`, `Set-Cookie: sid=SEKRET-sintetico`, `{"passwordHash":"SEKRET-sintetico"}`, `secretKey=>SEKRET-sintetico`, `private_key=SEKRET-sintetico`, `Bearer%20SEKRET-sintetico` e o JSON com escape profundo (`\\\"password\\\":\\\"SEKRET-sintetico\\\"`)
- **THEN** nenhum dos logs contém `SEKRET-sintetico`

#### Scenario: Função de redação preservada
- **WHEN** a suíte `redact-sensitive.spec.ts` e os blocos de `redact-sensitive.qa.spec.ts` que chamam `redactSensitive` direto (inclusive ReDoS a 200 mil e 1M de caracteres) rodam sem alteração
- **THEN** todos passam
