## ADDED Requirements

### Requirement: Toda chamada fetch de saída do backend usa o helper com timeout
Toda chamada HTTP de saída feita com `fetch` em `packages/backend/src` SHALL passar por
`fetchWithTimeout` (`shared/http/fetch-with-timeout.ts`) e SHALL NOT chamar `fetch` diretamente, exceto dentro do
próprio helper e em arquivos `*.spec.ts`.

#### Scenario: Nenhum fetch cru fora do helper
- **WHEN** se executa `grep -rn "fetch(" packages/backend/src --include=*.ts | grep -v ".spec.ts" | grep -v "shared/http/fetch-with-timeout.ts"`
- **THEN** não há resultado

### Requirement: O helper aborta uma chamada que nunca recebe resposta
`fetchWithTimeout(input, init?, timeoutMs?)` SHALL abortar a requisição e rejeitar a promise quando o destino aceita
a conexão e não responde dentro de `timeoutMs` (padrão: o valor configurado a partir de `HTTP_FETCH_TIMEOUT_MS`).
Uma resposta recebida antes do limite SHALL resolver normalmente, sem qualquer alteração de corpo, status ou
cabeçalhos.

#### Scenario: Servidor que nunca responde
- **WHEN** `global.fetch` é mockado para devolver uma Promise que nunca resolve e o tempo é avançado (`jest.useFakeTimers()` + `jest.advanceTimersByTimeAsync`) até `timeoutMs`
- **THEN** a promise de `fetchWithTimeout` rejeita (abort), sem esperar além de `timeoutMs`

#### Scenario: Resposta antes do limite
- **WHEN** `global.fetch` resolve com uma `Response` 200 antes de `timeoutMs` se esgotar
- **THEN** `fetchWithTimeout` resolve com essa mesma `Response`, sem abortar

### Requirement: O timeout do chamador é combinado com o do helper, nunca substituído
Quando `init.signal` é informado pelo chamador, `fetchWithTimeout` SHALL combinar esse sinal com o seu próprio
`AbortSignal.timeout(timeoutMs)` via `AbortSignal.any`, de forma que o abort do chamador continue funcionando e o
timeout do helper também se aplique. Quando `init.signal` não é informado, `fetchWithTimeout` SHALL usar apenas o seu
próprio `AbortSignal.timeout(timeoutMs)`.

#### Scenario: Chamador aborta antes do timeout do helper
- **WHEN** `fetchWithTimeout` é chamado com `init.signal` de um `AbortController` próprio, e esse controller chama `.abort()` antes de `timeoutMs` se esgotar
- **THEN** a requisição é abortada pelo sinal do chamador, sem esperar `timeoutMs`

#### Scenario: Sem signal do chamador
- **WHEN** `fetchWithTimeout` é chamado sem `init.signal`
- **THEN** a requisição ainda é abortada em `timeoutMs` pelo timeout interno do helper

### Requirement: O valor padrão do timeout vem de uma variável de ambiente validada por schema
`HTTP_FETCH_TIMEOUT_MS` SHALL ser declarada em `config/env.schema.ts` como um inteiro entre 1000 e 60000, com padrão
`15000`, e SHALL ser a única fonte do valor padrão usado por `fetchWithTimeout` quando o chamador não passa
`timeoutMs` explícito. A variável SHALL estar documentada em `packages/backend/.env.example` e em
`docs/ENVIRONMENT_VARIABLES.md`.

#### Scenario: Variável ausente usa o padrão
- **WHEN** o backend sobe sem `HTTP_FETCH_TIMEOUT_MS` definida no ambiente
- **THEN** o valor efetivo usado pelo helper é `15000`

#### Scenario: Variável fora da faixa impede a subida
- **WHEN** o backend sobe com `HTTP_FETCH_TIMEOUT_MS=500` (abaixo de 1000) ou `HTTP_FETCH_TIMEOUT_MS=abc` (não numérico)
- **THEN** `validateEnv` lança um erro listando o problema de `HTTP_FETCH_TIMEOUT_MS`, e o processo não inicia

### Requirement: Um publisher nunca lança por timeout de rede
Um `SocialPublisher` com I/O que usa `safeFetch` (`telegram`, `discord`, `instagram`, `line`, `notion`, `postiz`,
`vk`, `wechat`, `weibo`, `whatsapp`, `x`) SHALL devolver `{ success: false, retryable: true, errorMessage }` — e
SHALL NOT lançar uma exceção — quando a chamada ao canal estoura o timeout configurado.

#### Scenario: Canal nunca responde durante a publicação
- **WHEN** `publish(credential, payload)` é chamado num desses publishers com `global.fetch` mockado para nunca resolver, e o tempo é avançado até o timeout configurado
- **THEN** a promise de `publish` resolve (não rejeita) com `{ success: false, retryable: true }` e `errorMessage` não vazio, para os 11 publishers cobertos pelo contrato compartilhado (`describePublisherContract`)
