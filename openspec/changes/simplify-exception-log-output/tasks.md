Comandos `yarn` rodam no Windows (PowerShell; ver `CLAUDE.md` da raiz). Teste antes do código: o teste novo deve **falhar**
contra o código atual. Valores sintéticos em todo teste (nenhum token, senha, URL de banco ou e-mail real).
Pré-requisitos: (1) o dono responde D-A a D-E em `design.md` (recomendadas: A em todas); (2) `add-global-exception-filter`
arquivada ou, no mínimo, o código dela na branch (o filtro e os specs já existem em `packages/backend/src/modules/shared/errors/`).
Arquivos fora desta lista não mudam: `redact-sensitive.ts` e `redact-sensitive.spec.ts` ficam como estão.

## 1. Testes primeiro (executor: backend)

- [ ] 1.1 Em `all-exceptions.filter.spec.ts`, bloco `log do servidor`, escrever os cenários novos do spec
  `global-error-handling`: erro de biblioteca sem a mensagem (URL de banco sintética), `SyntaxError` real de `JSON.parse`,
  Prisma traduzido sem mensagem nem `meta` (log com `P2002`), string/objeto lançado (só o tipo), `ServiceUnavailableException`
  com mensagem no log, classificação com a mesma mensagem em `Error` e em `ServiceUnavailableException`, erro de classe
  `ConnectTimeoutError` com `code` `ECONNREFUSED`, `code` fora do formato omitido, `Logger.warn` não chamado, segunda
  camada em `InternalServerErrorException` com `password=` e `Bearer`. Verificar com `yarn --cwd packages/backend test
  --testPathPattern=all-exceptions.filter.spec` e **confirmar que os cenários de supressão FALHAM** (o código atual loga a
  mensagem) e que os de `HttpException` e de nível passam
- [ ] 1.2 No mesmo arquivo, cenários da stack: só linhas `^\s+at `, sem `Error:`; mensagem com quebra de linha imitando
  frame; mensagem trocada depois da criação (sem segundo argumento no `Logger.error`); `cause` fora do log; `Error` de
  terceiro com mensagem de 1M de caracteres termina em < 1000 ms sem o texto no log. Verificar com o mesmo comando e
  **confirmar a falha**
- [ ] 1.3 No mesmo arquivo, o cenário "Formatos que escapavam da regex" como `it.each` com os oito formatos do spec (URL
  `postgresql://app:SEKRET-sintetico@postgres:5432/db`, `Cookie`, `Set-Cookie`, `passwordHash`, `secretKey=>`, `private_key`,
  `Bearer%20...`, escape profundo) lançados como `new Error(texto)`; afirma ausência de `SEKRET-sintetico` no log. Verificar
  com o mesmo comando e **confirmar a falha** nos formatos que a regex atual não cobre
- [ ] 1.4 Ajustar `redact-sensitive.qa.spec.ts`: em `pelo log do filtro (mensagem e stack)`, `#243 pelo log real do filtro` e
  `#242 pelo log real do filtro`, trocar `runFilter(new Error(input))` por `runFilter(new ServiceUnavailableException(input))`
  (a mensagem entra e a regex age, `[redacted]` presente); acrescentar o par com `new Error(input)` afirmando ausência do
  segredo, `Error` presente, resposta 500 genérica e **sem** `[redacted]`. Não tocar nos blocos que chamam `redactSensitive`
  direto (matriz, JWT, ReDoS 200 mil, 1M). Verificar com `yarn --cwd packages/backend test
  --testPathPattern=redact-sensitive` e **confirmar que o par com `Error` falha** (o código atual redige e mantém `Error`,
  mas o teste novo exige a mensagem fora do log)
- [ ] 1.5 Em `all-exceptions.filter.qa.spec.ts`, `erro com code string e message sensível`, acrescentar que o log contém
  `ECONNREFUSED`. Verificar com `yarn --cwd packages/backend test --testPathPattern=all-exceptions.filter.qa`

## 2. Filtro (executor: backend)

- [ ] 2.1 Em `shared/errors/all-exceptions.filter.ts`, método `log`: classificar pela exceção **original**
  (`instanceof HttpException`, D3), montar a linha com id, método, rota por template, status, classe (`constructor.name` ->
  `name` -> `Error`; `typeof` para não-`Error`) e código (`string` casando `^[\w.-]{1,64}$`), acrescentar `: <mensagem>`
  passada por `redactSensitive` só para `HttpException`, e remover o ramo `typeof exception === 'string'`. Manter
  `Logger.error` e as condições de quando logar. Verificar com `yarn --cwd packages/backend test
  --testPathPattern="all-exceptions.filter"` (1.1, 1.3 e 1.5 passam)
- [ ] 2.2 No mesmo arquivo, helper privado de stack (D5): sem stack se não for `Error`/`stack` textual ou se a mensagem
  não aparecer na stack; remover a primeira ocorrência da mensagem com `indexOf` + `slice` (sem regex montada da mensagem);
  manter só linhas `^\s+at `; passar por `redactSensitive`. Verificar com `yarn --cwd packages/backend test
  --testPathPattern="all-exceptions|redact-sensitive"` (1.2 e 1.4 passam, incluindo o 1M)
- [ ] 2.3 Conferir que nada além do log mudou: status e corpo das respostas, `X-Request-Id`, ramo não HTTP e
  `translatePrisma` intactos. Verificar com `git diff --stat packages/backend/src/modules/shared/errors` (só
  `all-exceptions.filter.ts` e os três specs de 1.1 a 1.5) e a suíte `all-exceptions` inteira verde

## 3. Documentação e verificação (executor: backend)

- [ ] 3.1 Se a linha do `AllExceptionsFilter` em `packages/backend/CLAUDE.md` (Global setup) descrever o conteúdo do log
  ("detail only in the log"), ajustar para "log com classe, código e status; mensagem só de `HttpException`". Verificar com
  `grep -n "AllExceptionsFilter" packages/backend/CLAUDE.md`
- [ ] 3.2 Suíte inteira, tipos e lint sem `--fix`. Verificar com `yarn --cwd packages/backend test && yarn --cwd
  packages/backend type-check && yarn --cwd packages/backend lint:check`
- [ ] 3.3 Prova de comportamento com o backend rodando e valores sintéticos: provocar um 500 real (rota que lança erro de
  terceiro, p.ex. o banco parado) e procurar o `X-Request-Id` no log do servidor; conferir classe, rota e status, e a ausência
  da mensagem. Verificar com `curl -i` (saída anexada à PR, sem cookies nem tokens) e `docker compose logs backend | grep <id>`

## Workflow follow-up

Depois da implementação: `qa` repete os formatos da lista da #224 (URL com credencial, `Cookie`, `passwordHash`,
`secretKey`, `private_key`, `=>`, `%20`, escape profundo) pelo log real do filtro e abre `[qa]` se algum aparecer (não
corrige código); `devops` confirma que nenhum coletor, alerta ou painel depende do texto da mensagem no log (não achei
nenhum em `docker-compose*.yml`, `.github` e `nginx`); `reviewer` e `security` revisam D3 e D5; arquivar com `openspec
archive simplify-exception-log-output` somente depois da revisão e **depois** de `add-global-exception-filter` estar
arquivada. Ficam como change/issue própria, não aqui: trocar as três mensagens de 5xx que repassam texto de API externa
(`tiktok-shop.service.ts:213`, `aliexpress.provider.ts:76`, `jd-union.provider.ts:73`).
