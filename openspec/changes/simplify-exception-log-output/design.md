# Design

Respeita as decisões da change `add-global-exception-filter`: **D1** (500 genérico em pt-BR, id só no cabeçalho
`X-Request-Id`), **D2** (só log, sem `AuditLog`) e id gerado no servidor, nunca copiado de `x-request-id`. Nada daqui
altera status ou corpo de resposta; muda só o conteúdo da linha de log.

## Princípio

Em vez de tentar reconhecer todo formato de segredo no texto de um erro (lista que nunca fecha, ver #241, #242, #243),
**não ler o texto de quem não é o nosso código**. A regex continua, mas como segunda camada para o texto que ainda precisa
ser logado.

## Decisões do dono (com recomendação)

### D-A. O que a stack faz quando a mensagem é suprimida
- **A (recomendada): stack só com as linhas de frame, sem a mensagem.** Para localizar o erro (`TypeError` em
  `categories.service.ts:62`) a stack é o que mais vale. Frame traz caminho de arquivo, função e linha, não valor de dado.
- B: nenhuma stack. Máxima segurança, mas um `TypeError` fica diagnosticável só por classe + rota.
- C: stack inteira passada pela regex (hoje). É onde a mensagem volta ao log, porque a primeira linha da stack é
  `Classe: mensagem`.

Risco residual de A, que o dono aceita ao escolher: um nome de função ou caminho gerado a partir de dado (função criada
com `new Function`/`eval`, nome de propriedade vindo de entrada) apareceria no frame; o caminho absoluto pode mostrar o
usuário do sistema. Nenhum desses carrega valor de negócio no código atual, e a stack ainda passa por `redactSensitive`.

### D-B. `HttpException` com status >= 500 é "erro da própria aplicação"?
- **A (recomendada): sim, a mensagem entra e passa pela regex.** São 5xx escritos por nós (`*_KEY não configurada`,
  "Falha ao chamar a API da AliExpress") e a mensagem é o diagnóstico.
- B: não, trata como terceiro (só classe, código, status). Fecha a brecha das três exceções que repassam texto de API
  externa (`tiktok-shop.service.ts:213`, `aliexpress.provider.ts:76`, `jd-union.provider.ts:73`), mas esconde o motivo
  dos `*_KEY não configurada`, que são justamente o que quem opera precisa ler.

Com A, o texto externo dessas três exceções depende só da regex no log (e já vai ao cliente no corpo da resposta, o que é
anterior a esta change). Recomendação: A aqui e abrir change própria para trocar essas três mensagens por texto fixo.

### D-C. Registrar `meta` do Prisma (`target`, `modelName`)?
- **A (recomendada): não nesta change.** O Prisma 7 com `@prisma/adapter-pg` coloca no `meta` dados do driver cuja forma
  não foi conferida; o código (`P2002`), a rota e a stack já localizam o service.
- B: logar `meta.modelName` e `meta.target` só quando cada item for string com formato de identificador
  (`^[A-Za-z0-9_]{1,64}$`). Diz qual unicidade falhou. Fica para depois, se faltar.

### D-D. O nível do log muda?
- **A (recomendada): não.** Continua `error` para 5xx e para Prisma traduzido, como hoje: não muda coleta nem alerta, e os
  testes que espionam `Logger.prototype.error` seguem valendo.
- B: Prisma traduzido (409/404) em `warn`, já que a resposta é um resultado esperado e não falha do servidor. Reduz ruído,
  mas troca o teste de log do `P2002` e pede confirmação do devops sobre alertas.

### D-E. Teto de tamanho da mensagem antes da regex?
- **A (recomendada): não.** Mensagem de terceiro deixa de ser lida; só `HttpException` chega à regex e a regex já é
  testada a 200 mil e 1M de caracteres.
- B: truncar em 2.000 caracteres no filtro. Elimina a classe ReDoS no filtro, mas é código e teste a mais para um risco já
  coberto.

## Decisões técnicas (do spec-writer)

### D3. O que é "erro da própria aplicação"
**`exception instanceof HttpException`**, avaliado sobre a exceção **original** lançada, nunca sobre a que o filtro
constrói a partir do Prisma (`translatePrisma` devolve `ConflictException`/`NotFoundException`; essas são do filtro, e o
erro de origem é do Prisma, logo biblioteca).

- Não depende da mensagem nem de texto: só da cadeia de protótipos, que o terceiro não controla.
- Por que não `instanceof Error` + "não é do Prisma": `TypeError`, `SyntaxError` e `RangeError` são do runtime, e a
  mensagem deles pode trazer dado (`JSON.parse` devolve `Unexpected token 'h', "hello wor"... is not valid JSON`).
- Por que não criar `AppError`: nenhum código do caminho de requisição lança `Error` cru (`throw new Error` só existe em
  `config/env.schema.ts`, `marketplace-provider.registry.ts` no boot e dentro de um `try` em
  `awin-link-builder.service.ts:95`, conferido na change anterior). Um erro do código que não seja `HttpException` cai no
  caso "terceiro" e continua diagnosticável por classe + stack. Se um dia houver `AppError`, entra como segunda condição.
- Mensagem vem de `exception.message`, que o `HttpException` do Nest deriva do `getResponse()` (string, ou o `message` do
  objeto). Para `message` em array, `HttpException` usa o texto da classe; sem tratamento especial.

Classificação:

| Entrada | Classe no log | Código | Mensagem | Stack (sem mensagem) |
|---|---|---|---|---|
| `HttpException` 5xx | `constructor.name` | `code` se houver | sim, via regex | sim |
| Prisma traduzido (P2002/P2025/P2003) | `PrismaClientKnownRequestError` | `P20xx` | não | sim |
| Qualquer outro `Error` (Prisma, driver, axios, `TypeError`...) | `constructor.name` | `code` se houver | não | sim |
| Valor que não é `Error` (string, objeto, `null`, número, `Symbol`) | `typeof` | não | não | não |

`HttpException` < 500 continua sem log.

### D4. O que sobra na linha de log com a mensagem suprimida
`[<id>] <MÉTODO> <rota-template> -> <status> <Classe>[ <código>]` (mais `: <mensagem>` só para `HttpException`), e a stack
como segundo argumento do `Logger.error`. Cada item e a origem:

- **id:** `randomUUID()` do filtro, o mesmo de `X-Request-Id`.
- **método:** `request.method`.
- **rota:** `request.route?.path` (template; vazio sem rota resolvida). Nunca `request.url`.
- **status:** o que a resposta usa.
- **classe:** `exception.constructor.name`; se vazio (classe anônima), `exception.name`; se vazio, `Error`. Não é logado
  `exception.name` à parte: é propriedade mutável, a classe basta.
- **código:** `exception.code` só se for `string` que casa `^[\w.-]{1,64}$` (cobre `P2002`, `ECONNREFUSED`, `23505`).
  Código fora desse formato é omitido: protege contra biblioteca que põe texto no `code`.
- **não entram:** `cause`, `meta`, `config`, `request`, `response`, `errorCode`, corpo, cabeçalhos, query, cookies, IP,
  e-mail.

### D5. Como a stack fica sem a mensagem
1. Se `exception` não é `Error` ou `stack` não é `string`: nenhuma stack.
2. Se `message` é não vazia e `stack.indexOf(message) === -1` (stack ou mensagem alteradas depois da criação): nenhuma
   stack.
3. Remove a primeira ocorrência de `message` da stack com `indexOf` + `slice` (não constrói regex a partir da mensagem;
   mensagem de 1M de caracteres custa uma busca de string).
4. Mantém só as linhas que casam `^\s+at ` e passa o resultado por `redactSensitive`.

O passo 3 antes do 4 existe porque uma mensagem com quebra de linha pode conter uma linha que imita frame
(`"x\n    at password=abc"`): removida a mensagem inteira, o que sobra é só o que o V8 escreveu depois dela.

### D6. Os testes de 1M caracteres
- Os testes de `redact-sensitive.qa.spec.ts` que chamam `redactSensitive` direto (inclusive o bloco "1M" e o de 200 mil)
  **ficam como estão**: a função continua exportada, usada como segunda camada, e a proteção contra ReDoS dela continua
  valendo para o texto de `HttpException`.
- O teste `#242 pelo log real do filtro: 200 mil "eyJ"` (hoje com `new Error(...)`, que passaria a ignorar a mensagem e
  provar nada) passa a usar `ServiceUnavailableException`, para continuar exercitando a regex pelo filtro.
- **Novo:** `Error` de terceiro com mensagem de 1M de caracteres: o log sai rápido (< 1000 ms) e não contém trecho da
  mensagem.

### D7. Ordem com a change anterior
O delta usa `MODIFIED` com o nome exato dos requisitos de `add-global-exception-filter`. `openspec validate` aceita porque
cada change é validada sozinha; o `archive` desta exige que a anterior já tenha sido arquivada (ver `proposal.md`).

## Testes: o que continua e o que muda

Continuam sem alteração:
- `redact-sensitive.spec.ts` (79 linhas, função pura).
- `redact-sensitive.qa.spec.ts`: blocos que chamam `redactSensitive` direto (`não vaza` direto, matriz, JWT, regressão,
  "não mascara a mais", efeitos aceitos, ReDoS e 1M).
- `all-exceptions.filter.spec.ts`: baseline, `HttpException` preservada, Prisma traduzido, erro desconhecido, contexto
  não HTTP, id de requisição, 4xx sem log, contrato do frontend. Os testes de log (`P2002 é logado uma vez com id e
  código`, `traz id, método e rota`, `redige JWT, senha e e-mail...`) continuam passando; o último passa a provar a
  supressão e ganha uma variante com `ServiceUnavailableException` que prova a regex.
- `all-exceptions.filter.qa.spec.ts`: registro, webhooks, `x-request-id` hostil, valores exóticos, contexto não HTTP,
  bordas de redação (função direta).

Mudam:
- `redact-sensitive.qa.spec.ts`, `pelo log do filtro (mensagem e stack)` (it.each de `LEAKS`), `#243 pelo log real do
  filtro` e `#242 pelo log real do filtro`: hoje afirmam `toContain('[redacted]')` com `new Error(input)`. Passam a usar
  `ServiceUnavailableException(input)` (mensagem entra, regex age, `[redacted]` presente); ganha um par com `new Error(input)`
  que afirma ausência do segredo e presença da classe, sem `[redacted]`.
- `all-exceptions.filter.qa.spec.ts`, `erro com code string e message sensível`: acrescenta que o log contém
  `ECONNREFUSED`.

## Riscos

- **Menos diagnóstico:** um erro de terceiro sem `code` fica só com classe, rota e stack. Mitigado por D-A (stack) e pelo
  id para correlacionar; se faltar, D-C e uma allowlist de mensagem são o próximo passo, sem voltar à regex como única
  barreira.
- **Regex segue como única barreira para as três 5xx com texto externo** (D-B). Aceito e registrado; a correção é trocar
  as mensagens.
- **Stack removida pelo passo 2** quando a biblioteca altera a mensagem depois de criar o erro: perde-se a stack nesse
  caso; o oposto (vazar mensagem antiga) seria pior.
- **Formato da linha muda:** se existir coletor com parser por texto, ajustar (ver `Impact`).
