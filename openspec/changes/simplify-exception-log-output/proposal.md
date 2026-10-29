# Proposal

## Why

Recomendação do QA na #224 (change `add-global-exception-filter`). O log do `AllExceptionsFilter`
(`packages/backend/src/modules/shared/errors/all-exceptions.filter.ts`) grava a **mensagem e a stack de qualquer erro**
e depende só de regex (`redact-sensitive.ts`) para tirar segredo. O QA fez três rodadas (#241, #242, #243, todas
fechadas) e **cada rodada achou um formato fora do perímetro da regex**: aspas e Basic auth, ReDoS em `eyJeyJ...`, aspas
escapadas. A rodada seguinte ainda acharia outro: URL com credencial e host sem ponto (`postgresql://app:S@postgres:5432`),
`Cookie`/`Set-Cookie`, `passwordHash`, `secretKey`, `private_key`, separador `=>`, JWT depois de `%20`, escape profundo
(`\\\"`). Uma lista de formatos nunca fecha: o desenho está errado, não a regex.

Quem sente: quem opera (log com segredo de banco, cookie ou chave de terceiro vira incidente de vazamento no coletor de
logs) e o dono, que paga mais uma rodada de QA a cada formato novo.

**Estado atual (conferido no código):**

- `all-exceptions.filter.ts:71-89` (`log`): monta `[id] MÉTODO rota -> status Classe CÓDIGO: <redactSensitive(message)>` e
  passa `redactSensitive(exception.stack)` como segundo argumento do `Logger.error`. Vale para qualquer erro, inclusive
  string lançada (`typeof exception === 'string'`).
- `redactSensitive` só é chamada por esse método (`grep` em `src`, fora de specs).
- Erros de terceiros chegam ao filtro com texto livre: `PrismaClientValidationError` e `PrismaClientUnknownRequestError`
  trazem argumentos da consulta; erro de driver pode trazer a URL de conexão; `SyntaxError` de `JSON.parse` embute trecho
  do corpo; erro de HTTP client traz URL e cabeçalhos.
- `HttpException` 5xx **também** pode carregar texto de terceiro: `tiktok-shop.service.ts:213` (`body.message`),
  `aliexpress.provider.ts:76` (`this.errorMessage(data)`) e `jd-union.provider.ts:73` (`errorMessage(data)` ou
  `result?.message`) lançam `InternalServerErrorException` com a mensagem da API externa. Os demais 5xx achados
  (`payments.service.ts:56,147,200`, `credential-crypto.service.ts:20,38`, providers de eBay, Etsy, Rakuten, Shopee,
  TikTok com `*_KEY não configurada`) são texto fixo do código.

## What Changes

- **O log passa a registrar só o que não carrega valor de dado:** id, método, rota por template, status, classe do erro
  e código (`P2002`, `ECONNREFUSED`...) quando existir e tiver formato de código. **A mensagem não entra** para erro de
  biblioteca, erro nativo do JS nem valor lançado que não é `Error`.
- **A mensagem entra só para `HttpException`** (erro da própria aplicação, ver `design.md` D3) e continua passando por
  `redactSensitive` como segunda camada.
- **Stack sem a mensagem:** só as linhas de frame (`    at ...`), com a mensagem removida da stack; se a mensagem não
  for encontrada na stack, nenhuma stack. A stack também passa por `redactSensitive`.
- **`redactSensitive` fica** (mesmo arquivo, mesma função, mesmos testes); deixa de ser a única barreira.
- **Não muda:** status e corpo de toda resposta (D1 da change anterior: 500 genérico em pt-BR, id só no cabeçalho
  `X-Request-Id`); só log, sem `AuditLog` (D2); id gerado no servidor; quais erros são logados (5xx e Prisma traduzido); o
  nível do log (`error`, ver D5); rota por template; nenhuma linha de log por 4xx.
- **Fora de escopo:** trocar o texto das três `InternalServerErrorException` que repassam mensagem de API externa (também
  vai ao cliente no corpo; change própria, afeta `block-ssrf-in-channel-integrations`); `AppError` base para erros do
  código; log estruturado/pino; mais padrões na regex; mudar o nível do log; registrar `meta` do Prisma.

## Relação com outras changes

- `add-global-exception-filter` (9/10 tarefas; a 3.2 segue aberta e a change **não foi arquivada**): esta change é um delta
  sobre os requisitos "Detalhe no log do servidor" e "Log sem segredo nem dado pessoal" da capability
  `global-error-handling`, que hoje só existe nessa change (`openspec/specs/` não a tem). **Arquivar
  `add-global-exception-filter` primeiro**; sem isso, o `MODIFIED` daqui não tem o que modificar no `archive`.
- Nenhuma outra change toca `all-exceptions.filter.ts` ou `redact-sensitive.ts` (conferido por `grep` em
  `openspec/changes`).

## Capabilities

### New Capabilities
(nenhuma)

### Modified Capabilities
- `global-error-handling`: o log do filtro registra só classe, código e status do erro; mensagem apenas para erro da
  própria aplicação; stack sem a mensagem; a redação por regex vira segunda camada.

## Impact

- **Backend:** `shared/errors/all-exceptions.filter.ts` (método `log` e dois helpers privados);
  `all-exceptions.filter.spec.ts`, `all-exceptions.filter.qa.spec.ts` e `redact-sensitive.qa.spec.ts` (ajustes listados em
  `design.md`). `redact-sensitive.ts` e `redact-sensitive.spec.ts` não mudam. Uma linha em `packages/backend/CLAUDE.md`
  (Global setup) se a descrição do log ali ficar desatualizada.
- **Resposta HTTP, banco, env, frontend, docs:** nenhuma mudança.
- **Operação:** o formato da linha de log muda (sem `: <mensagem>` para erro de terceiro). Se algum alerta ou painel
  procura texto da mensagem, deixa de achar; nenhum existe no repositório (conferir com o devops antes do deploy).
