Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz); a partir do WSL use `cmd.exe /c "cd /d <caminho> && yarn ..."`.
Teste antes do código: o teste deve **falhar** contra o código atual. Valores sintéticos em todo teste (nenhum token,
senha ou e-mail real).
Pré-requisito: o dono responde D1 e D2 em `design.md` (recomendadas: D1-A mensagem fixa em pt-BR sem id no corpo; D2-A só log).
Se `generated/prisma` não existir, rodar `yarn --cwd packages/backend prisma:generate` antes dos testes.
Ordem entre changes: sem dependência. Se `fix-feedback-integrity` já criou `shared/prisma/is-unique-violation.ts`, o filtro o reutiliza.

## 1. Testes primeiro (executor: backend)

- [x] 1.1 Baseline "a confirmar": em `packages/backend/src/modules/shared/errors/all-exceptions.filter.spec.ts`, um módulo de
  teste (`Test.createTestingModule`, controller de teste que lança o que o teste mandar, `ValidationPipe` global igual ao
  `main.ts`, **sem** o filtro) com `PrismaClientKnownRequestError` `P2002` e `Error` cru, registrando status e corpo
  (esperado hoje: 500 e `{ statusCode: 500, message: 'Internal server error' }`). Verificar com `yarn --cwd packages/backend
  test --testPathPattern=all-exceptions` e anotar na PR o status/corpo reais; se diferirem do esperado, corrigir o texto
  do spec antes de seguir
- [x] 1.2 No mesmo spec, escrever os cenários do spec `global-error-handling` registrando o filtro: `HttpException`
  preservada (400, 401, 403, 404, 409, `ThrottlerException` 429, corpo igual a `getResponse()`), lista do `ValidationPipe`,
  `P2002`/`P2025`/`P2003` sem texto do Prisma, `P2014`/`P1001` -> 500, erro cru, erro estilo axios, `throw` de string/objeto,
  `getType() !== 'http'`, `P2002` capturado no service (filtro não acionado), contrato com `getApiErrorMessage` (importar de
  `packages/frontend/src/lib/errors.ts` não é permitido entre pacotes: replicar a leitura de `message` no teste). Verificar
  com o mesmo comando e **confirmar que os cenários do Prisma e do 500 FALHAM** (sem filtro) e que os de `HttpException`
  passam ou falham só por falta do registro
- [x] 1.3 Criar `packages/backend/src/modules/shared/errors/redact-sensitive.spec.ts`: `Bearer <token>`, JWT sintético
  (`eyJ...`), `password=`, `token=`, `api_key=`, e-mail e texto sem segredo (inalterado). Verificar com `yarn --cwd
  packages/backend test --testPathPattern=redact-sensitive` e **confirmar a falha** (módulo inexistente)
- [x] 1.4 No spec do filtro, cenários de log com `Logger` espionado: uma chamada com id igual ao `X-Request-Id`, rota por
  template sem query/parâmetro, sem JWT/senha/e-mail/corpo/cabeçalho/IP, id diferente de um `x-request-id` de entrada, sem
  log para 4xx, log para `P2002` e para `ServiceUnavailableException`. Verificar com `yarn --cwd packages/backend test
  --testPathPattern=all-exceptions` e **confirmar a falha**

## 2. Filtro e registro (executor: backend)

- [x] 2.1 Criar `shared/errors/redact-sensitive.ts` (função pura conforme `design.md`). Verificar com `yarn --cwd
  packages/backend test --testPathPattern=redact-sensitive`
- [x] 2.2 Criar `shared/errors/all-exceptions.filter.ts` (`@Catch()`): ramo `HttpException` (status + `getResponse()`
  intactos), ramo Prisma (`P2002` e `P2003` -> `ConflictException`, `P2025` -> `NotFoundException`, mensagens fixas pt-BR,
  sem `meta` nem mensagem original; reutilizar o helper de `P2002` se existir), ramo desconhecido (500 `{ statusCode,
  message }` com a constante de D1), `X-Request-Id` via `randomUUID()`, log por `Logger` com redação e rota por template,
  delegar a `BaseExceptionFilter` quando o contexto não for HTTP. Verificar com `yarn --cwd packages/backend test
  --testPathPattern="all-exceptions|redact-sensitive"` (grupo 1 passa, com o baseline 1.1 ajustado para o filtro registrado)
- [x] 2.3 Registrar `{ provide: APP_FILTER, useClass: AllExceptionsFilter }` nos `providers` de `src/app.module.ts`
  (importar `APP_FILTER` de `@nestjs/core`), sem mexer nos guards. Acrescentar uma linha em "Global setup" de
  `packages/backend/CLAUDE.md` sobre o filtro. Verificar com `grep -rn "APP_FILTER" packages/backend/src --include=*.ts`
  (um registro fora de specs) e `yarn --cwd packages/backend type-check`
- [x] 2.4 Confirmar que nenhum controller ganhou `catch` e listar na PR os `catch` existentes que traduzem erro: nenhum em
  controller, só `campaigns.service.ts:222` em service (idempotência, mantido). Verificar com `grep -rn "catch" packages/backend/src
  --include=*.controller.ts` sem resultado e `grep -rnE "P20[0-9]{2}" packages/backend/src --include=*.ts` fora de specs
  mostrando só o filtro (e o helper de `P2002`, se existir) e `campaigns.service.ts`

## 3. Verificação (executor: backend)

- [x] 3.1 Suíte inteira, tipos e lint sem `--fix`. Verificar com `yarn --cwd packages/backend test && yarn --cwd
  packages/backend type-check && yarn --cwd packages/backend lint:check` (nenhum teste existente de erro de domínio muda
  de status)
- [ ] 3.2 Prova de comportamento com o backend rodando e valores sintéticos: provocar um `P2002` real (criar duas vezes o
  mesmo registro único por uma rota que não o trate, ex.: categoria com mesmo nome, se houver unicidade; senão registrar
  no PR que só o teste cobre), um 404 de recurso de outro usuário e um 400 de validação, e confirmar status, corpo sem
  texto do Prisma e `X-Request-Id`; procurar o id no log do servidor. Verificar com `curl -i` (saída anexada à PR, sem
  cookies nem tokens)

## Workflow follow-up

Depois da implementação: `qa` valida os critérios de aceite da issue #224 (abre `[qa]` se algum falhar, não corrige
código); `devops` só precisa analisar se o log novo exige mudança de coleta (esperado: nenhuma); `reviewer` e `security`
revisam a redação de log; arquivar com `openspec archive add-global-exception-filter` somente depois da revisão.
