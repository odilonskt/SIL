# Tasks

Executor: `backend`. Rodar Node a partir do Windows quando aplicável (ver `CLAUDE.md` raiz). Nunca editar
`*.publisher.ts` além do necessário para o timeout — outro agente trabalha em paralelo nesses mesmos arquivos
(change `make-sales-post-dispatch-retry-safe`, branch `fix/automation-dispatch-reliability`); ver `design.md` para a
coordenação.

## 1. Variável de ambiente e helper

- [ ] 1.1 Criar `packages/backend/src/modules/shared/http/fetch-with-timeout.spec.ts` com os cenários dos requisitos
      "O helper aborta uma chamada que nunca recebe resposta" e "O timeout do chamador é combinado com o do helper,
      nunca substituído": `jest.useFakeTimers()`, `global.fetch` mockado (`jest.spyOn(global, 'fetch')`) devolvendo
      uma `Promise` que nunca resolve, avanço do tempo com `jest.advanceTimersByTimeAsync`, e um caso com
      `AbortController` próprio abortando antes do timeout do helper. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=fetch-with-timeout` falhando (módulo ainda não existe)
- [ ] 1.2 Declarar `HTTP_FETCH_TIMEOUT_MS` em `packages/backend/src/config/env.schema.ts`
      (`z.coerce.number().int().min(1000).max(60000).default(15000)`), acrescentar `HTTP_FETCH_TIMEOUT_MS=15000` a
      `packages/backend/.env.example` com um comentário curto, e uma linha na tabela de variáveis opcionais de
      `docs/ENVIRONMENT_VARIABLES.md`. Verificar com
      `grep -n "HTTP_FETCH_TIMEOUT_MS" packages/backend/src/config/env.schema.ts packages/backend/.env.example docs/ENVIRONMENT_VARIABLES.md`
      mostrando as três ocorrências
- [ ] 1.3 Implementar `packages/backend/src/modules/shared/http/fetch-with-timeout.ts`: constante
      `DEFAULT_FETCH_TIMEOUT_MS = 15_000`; `configureFetchTimeout(ms: number): void` (guarda o valor num módulo-nível);
      `fetchWithTimeout(input: string | URL, init?: RequestInit, timeoutMs?: number): Promise<Response>` que usa
      `timeoutMs ?? <valor configurado> ?? DEFAULT_FETCH_TIMEOUT_MS`, monta `AbortSignal.timeout(timeoutMs)` e, se
      `init?.signal` existir, combina com `AbortSignal.any([init.signal, AbortSignal.timeout(timeoutMs)])`. Em
      `packages/backend/src/main.ts`, logo após a leitura de `TRUST_PROXY_HOPS`, importar e chamar
      `configureFetchTimeout(configService.get<number>('HTTP_FETCH_TIMEOUT_MS'))`. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=fetch-with-timeout` passando e
      `yarn --cwd packages/backend type-check`

## 2. Troca dos call sites

- [ ] 2.1 Em `automation/publishers/publisher-errors.ts`, trocar o `fetch(input, init)` de `safeFetch` (linha 42) por
      `fetchWithTimeout(input, init)` (import de `shared/http/fetch-with-timeout`). Isso propaga o timeout para os 11
      publishers com I/O sem tocar em nenhum `*.publisher.ts`. Se a change `block-ssrf-in-channel-integrations` já
      tiver sido aplicada e `safeFetch` não existir mais (publisher migrado para `OutboundHttpService`), pular esta
      tarefa e registrar no PR. Verificar com `yarn --cwd packages/backend test --testPathPattern=publisher` passando
- [ ] 2.2 Trocar `fetch(` por `fetchWithTimeout(` (mesmo import, mesmos argumentos, nenhuma outra mudança de lógica)
      nas chamadas restantes: `automation/tiktok-shop/tiktok-shop.service.ts` (3), `discord-bot/infrastructure/discord-rest.client.ts` (1),
      `marketplace/awin/awin-link-builder.service.ts` (1),
      `marketplace/providers/aliexpress.provider.ts` (1), `marketplace/providers/ebay.provider.ts` (2),
      `marketplace/providers/etsy.provider.ts` (1), `marketplace/providers/jd-union.provider.ts` (1),
      `marketplace/providers/mercado-livre.provider.ts` (2), `marketplace/providers/rakuten.provider.ts` (1),
      `marketplace/providers/shopee.provider.ts` (1), `payments/providers/mercadopago.provider.ts` (2),
      `social-connections/social-connections.service.ts` (2), `telegram-bot/telegram-api.client.ts` (1). Verificar com
      `grep -rn "fetch(" packages/backend/src --include=*.ts | grep -v ".spec.ts" | grep -v "shared/http/fetch-with-timeout.ts"`
      vazio

## 3. Prova do timeout num publisher

- [ ] 3.1 Em `packages/backend/src/__mocks__/publisher-contract.ts`, acrescentar ao `describePublisherContract` o
      cenário "requisição que nunca responde vira falha transitória sem lançar": `jest.useFakeTimers()`,
      `fetchSpy.mockImplementation(() => new Promise(() => {}))`, chamar `create().publish(credential, payload)` sem
      aguardar ainda, `await jest.advanceTimersByTimeAsync(<timeout usado no teste>)`, então `await` o resultado e
      checar `result.success === false`, `result.retryable === true` e `result.errorMessage` não vazio;
      `afterEach`/`beforeEach` troca para `jest.useRealTimers()` nos demais cenários do mesmo describe para não
      quebrá-los. Verificar com `yarn --cwd packages/backend test --testPathPattern=publisher` passando para os 11
      publishers cobertos pelo contrato

## 4. Fechamento

- [ ] 4.1 Rodar a suíte completa, tipos e lint sem `--fix`. Verificar com
      `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check`
- [ ] 4.2 Confirmar que o `grep` do requisito "Nenhum fetch cru fora do helper" (tarefa 2.2) e a busca por
      `process.env.HTTP_FETCH_TIMEOUT_MS` fora de `env.schema.ts`/`main.ts` continuam vazios. Verificar com
      `grep -rn "fetch(" packages/backend/src --include=*.ts | grep -v ".spec.ts" | grep -v "shared/http/fetch-with-timeout.ts"`
      e `grep -rn "process.env.HTTP_FETCH_TIMEOUT_MS" packages/backend/src` vazios

## Workflow follow-up

`verifier` reexecuta os greps das tarefas 2.2/4.2 e a suíte de testes de forma independente. `devops` confirma que
`HTTP_FETCH_TIMEOUT_MS` está documentada nos `.env*.example` de produção/staging se existirem valores distintos do
padrão. Ao aplicar, reconciliar com `make-sales-post-dispatch-retry-safe` (só a linha 42 de `publisher-errors.ts` é
compartilhada) e, se `block-ssrf-in-channel-integrations` já estiver em andamento, revisar a tarefa 2.1 conforme a
nota ali. Arquivar esta change só depois da revisão (`openspec archive`).
