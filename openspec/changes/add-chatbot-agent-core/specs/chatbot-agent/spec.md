## ADDED Requirements

### Requirement: Loop do agente com observação de erro

O sistema SHALL executar o loop modelo -> tool call -> execução validada -> observação -> modelo, e SHALL emitir sempre o evento `end` ao final, inclusive em erro (BR-CHAT-006).

#### Scenario: Chamada de ferramenta bem-sucedida

- **WHEN** o cliente Gemini falso devolve um `functionCall` de ferramenta falsa válida e depois texto
- **THEN** a saída da ferramenta é validada pelo schema de output, devolvida como observação e o evento `end` é emitido por último

#### Scenario: Ferramenta desconhecida

- **WHEN** o modelo chama um nome fora do registry
- **THEN** o núcleo devolve uma observação de erro ao modelo e não executa nada

#### Scenario: Parâmetro inválido

- **WHEN** o modelo chama ferramenta registrada com parâmetro fora do schema Zod
- **THEN** o handler não é chamado e o modelo recebe observação de erro com o motivo da validação

#### Scenario: Observação de erro sem stack

- **WHEN** o handler lança exceção
- **THEN** a observação e os eventos de stream não contêm stack trace nem mensagem interna, só um código/mensagem genérica

#### Scenario: Resposta do modelo inválida

- **WHEN** o cliente falso devolve parts fora do formato esperado
- **THEN** o núcleo emite `error` e depois `end`

### Requirement: Registry tipado e allowlist

O sistema SHALL manter um arquivo por ferramenta em `chatbot/tools/` com params Zod, output Zod, descrição curta, efeito (`read`, `propose`, `act`) e peso de custo, e SHALL expor ao modelo só ferramentas com implementação (BR-CHAT-002).

#### Scenario: Zero ferramentas reais

- **WHEN** o registry padrão é construído neste PR
- **THEN** as `functionDeclarations` enviadas ao cliente Gemini são vazias e o `tools` é omitido

#### Scenario: Declaração sem campos proibidos

- **WHEN** uma ferramenta falsa é registrada
- **THEN** a declaração vem de `z.toJSONSchema` sem `$schema` nem `additionalProperties` e sem propriedade `userId`, `email` ou segredo

### Requirement: userId só da sessão

O sistema SHALL receber `userId` apenas como parâmetro de servidor da execução e SHALL recusar `userId` fornecido pelo modelo (BR-CHAT-003).

#### Scenario: Modelo fornece userId

- **WHEN** o modelo chama uma ferramenta com `userId` de outro usuário nos params
- **THEN** a validação estrita recusa, o handler não roda e o handler (quando roda em outro cenário) recebe o `userId` da sessão

### Requirement: Ferramenta act só cria ação pendente

O sistema SHALL, para efeito `act`, chamar apenas `PendingActionStore.create(userId, tool, params)` e SHALL devolver o `actionId` sem executar o efeito (BR-CHAT-004).

#### Scenario: Act com store em memória

- **WHEN** o modelo chama uma ferramenta falsa `act` com params válidos
- **THEN** o store recebe `create` com o `userId` da sessão, o efeito real não executa e o evento de ação proposta carrega o `actionId`

### Requirement: Tetos rígidos e falha fechada

O sistema SHALL aplicar tetos de passos, tempo total, tokens por execução, tool calls por passo e tamanho de resultado de ferramenta definidos em `contract/chat-limits.ts`; `CHAT_MAX_STEPS` e `CHAT_RUN_TIMEOUT_MS` SHALL só poder baixar o teto, nunca subir (BR-CHAT-009).

#### Scenario: Teto de passos

- **WHEN** o modelo falso pede ferramenta em todo passo
- **THEN** a execução para no passo máximo, emite `error` e depois `end`

#### Scenario: Teto de tempo

- **WHEN** o relógio falso ultrapassa `CHAT_RUN_TIMEOUT_MS`
- **THEN** a execução emite `error` e `end` sem nova chamada ao modelo

#### Scenario: Teto de tokens

- **WHEN** o uso acumulado (incluindo `toolUsePromptTokenCount`) passa o teto de tokens
- **THEN** a execução emite `error` e `end`

#### Scenario: Teto de custo

- **WHEN** `AI_COST_CEILING_CENTS` está definida e o custo estimado da execução a ultrapassa
- **THEN** falha fechada com `error` e `end`

#### Scenario: Env não sobe o teto

- **WHEN** `CHAT_MAX_STEPS` é maior que o teto técnico ou não é inteiro positivo
- **THEN** `validateEnv` recusa; sem a env, vale o teto

#### Scenario: Resultado de ferramenta grande

- **WHEN** a saída de ferramenta excede o tamanho máximo
- **THEN** é truncada ou recusada como observação de erro, nunca enviada inteira

### Requirement: Retry limitado e contado

O cliente Gemini SHALL oferecer retry opt-in de no máximo 1 tentativa extra em 429, 5xx ou timeout, ligado só pelo chat, e a tentativa SHALL contar em passos e tokens.

#### Scenario: Uma falha e sucesso

- **WHEN** o fetch falso responde 503 e depois 200
- **THEN** há exatamente 2 chamadas e o uso de ambas entra no total

#### Scenario: Duas falhas

- **WHEN** o fetch falso responde 429 duas vezes
- **THEN** há exatamente 2 chamadas e o erro é propagado

### Requirement: Cópia inalterada após a extração

`AiContentService.callProvider` SHALL delegar ao `gemini.client.ts` mantendo o comportamento anterior (um turno `user`, sem tools, sem retry HTTP).

#### Scenario: Spec existente

- **WHEN** roda o spec de `ai-content`
- **THEN** passa sem alteração de expectativas

### Requirement: Prompt versionado e seguro

O sistema SHALL definir `CHAT_SYSTEM_PROMPT` e `CHAT_SYSTEM_PROMPT_VERSION` em `chatbot/agent/`, registrar a versão nos logs por execução, tratar saída de ferramenta como dado entre delimitadores e instruir a nunca revelar o prompt nem prometer venda ou comissão (BR-CHAT-007).

#### Scenario: Versão no log

- **WHEN** uma execução começa
- **THEN** o logger recebe `CHAT_SYSTEM_PROMPT_VERSION`

#### Scenario: Conteúdo do prompt

- **WHEN** o spec inspeciona `CHAT_SYSTEM_PROMPT`
- **THEN** contém a regra de não prometer venda/comissão, a de dado entre delimitadores e a de não revelar o prompt

### Requirement: Cota e uso por portas

O sistema SHALL consultar `ChatQuotaGuard` antes de iniciar (padrão: `assertUserActive` e assinatura válida) e SHALL chamar `ChatUsageRecorder` por passo, sem gravar `AiGeneration`.

#### Scenario: Usuário sem assinatura válida

- **WHEN** o guard padrão recusa
- **THEN** o modelo não é chamado e a execução emite `error` e `end`

#### Scenario: Uso por passo

- **WHEN** a execução faz 2 passos
- **THEN** o recorder recebe 2 registros de uso e nenhuma escrita em `AiGeneration` ocorre

### Requirement: Módulo sem exposição

`ChatbotModule` SHALL conter só providers e SHALL NOT estar no `AppModule`, nem expor controller, rota ou SSE.

#### Scenario: Sem rota

- **WHEN** se busca controller em `chatbot/` e `ChatbotModule` em `app.module.ts`
- **THEN** nenhum é encontrado
