## ADDED Requirements

### Requirement: Registro de uso por chamada ao provedor de IA
O sistema SHALL gravar uma linha de `AiUsage` (`model`, `inputTokens`, `outputTokens`, `createdAt`) para cada chamada
HTTP bem-sucedida ao Gemini feita por `ai-content.service.ts`, lendo `usageMetadata` da resposta. A linha SHALL NOT
conter texto de prompt, texto gerado, `userId`, e-mail, IP nem qualquer dado pessoal. Os tokens de saída SHALL somar
`candidatesTokenCount` e `thoughtsTokenCount`. Uma falha ao gravar SHALL ser apenas logada e NUNCA derrubar nem alterar
o resultado da geração.

#### Scenario: Chamada bem-sucedida grava uma linha
- **WHEN** o Gemini responde 200 com `usageMetadata` `{ promptTokenCount: 120, candidatesTokenCount: 80, thoughtsTokenCount: 20 }`
- **THEN** existe uma linha de `AiUsage` com o `model` usado, `inputTokens = 120` e `outputTokens = 100`

#### Scenario: Cada tentativa cobrada conta
- **WHEN** uma variação é reprovada na validação e regenerada (2 chamadas ao Gemini)
- **THEN** há 2 linhas de `AiUsage`, uma por chamada

#### Scenario: Cache hit não grava
- **WHEN** a geração é servida do cache (`cached = true`) sem chamar o Gemini
- **THEN** nenhuma linha de `AiUsage` é criada

#### Scenario: Falha ao gravar não derruba a geração
- **WHEN** o `create` de `AiUsage` lança erro e o Gemini respondeu normalmente
- **THEN** a geração devolve as variações normalmente, o erro é logado sem texto de prompt nem dado do usuário, e nenhuma exceção sobe ao chamador

#### Scenario: Resposta de erro do provedor
- **WHEN** o Gemini responde HTTP não-ok (ex.: 429)
- **THEN** nenhuma linha de `AiUsage` é criada e o tratamento atual de erro (`provider_error`) não muda

#### Scenario: Linha sem dado pessoal
- **WHEN** o schema do modelo `AiUsage` é inspecionado
- **THEN** ele só tem `id`, `model`, `inputTokens`, `outputTokens`, `createdAt` (sem relação com `User`)

### Requirement: Agregado mensal de IA para o admin
`GET /admin/monitoring/ai` SHALL exigir `@Roles('ADMIN')` e devolver o agregado do mês civil corrente
(`America/Sao_Paulo`), todos os usuários somados: chamadas, tokens, custo em BRL, orçamento, `percentUsed`,
`alertLevel` (`ok` | `warning` | `exceeded`), `unpricedCalls` e lista por modelo. Custo = tokens x preço por modelo
(US$/MTok) x `AI_USD_BRL_RATE`. Nenhum nível de alerta SHALL bloquear ou alterar a geração de IA.

#### Scenario: Cálculo do custo
- **WHEN** o mês tem 1.000.000 de tokens de entrada e 100.000 de saída em `gemini-3.5-flash-lite` e `AI_USD_BRL_RATE = 5`
- **THEN** o custo é `(0,30 + 0,25) x 5 = R$ 2,75` e `calls` e os tokens batem com a soma das linhas do mês

#### Scenario: Só o mês corrente conta
- **WHEN** há linhas de `AiUsage` do mês anterior
- **THEN** elas não entram em `calls`, tokens nem custo

#### Scenario: Alerta a 80%
- **WHEN** o custo estimado é R$ 40,00 com `AI_MONTHLY_BUDGET_BRL = 50`
- **THEN** `percentUsed = 80` e `alertLevel = "warning"`

#### Scenario: Alerta a 100% sem bloqueio
- **WHEN** o custo estimado é R$ 50,00 ou mais
- **THEN** `alertLevel = "exceeded"` e a geração de IA para os usuários continua funcionando

#### Scenario: Abaixo de 80%
- **WHEN** o custo estimado é R$ 39,99
- **THEN** `alertLevel = "ok"`

#### Scenario: Modelo sem preço conhecido
- **WHEN** existem chamadas de um modelo fora da tabela de preços
- **THEN** elas entram em `calls`, tokens e `unpricedCalls`, o total em BRL não as inclui, e o custo desse modelo não é informado como R$ 0

#### Scenario: Mês sem chamadas
- **WHEN** não há linhas no mês
- **THEN** a resposta é 200 com zeros, `alertLevel = "ok"` e lista de modelos vazia

#### Scenario: Papel insuficiente
- **WHEN** um usuário `USER`, `SUPPORT` ou `ANALYST` chama o endpoint
- **THEN** a resposta é 403; sem token, 401

### Requirement: Orçamento e câmbio configuráveis e validados
`AI_MONTHLY_BUDGET_BRL` (padrão 50) e `AI_USD_BRL_RATE` SHALL ser declaradas em `env.schema.ts` com Zod (número
positivo) e documentadas em `docs/ENVIRONMENT_VARIABLES.md` e `.env.example`, incluindo que o custo é estimativa e que
o câmbio padrão é **Não verificado**. Nenhum código SHALL ler `process.env` direto para elas.

#### Scenario: Padrão do orçamento
- **WHEN** `AI_MONTHLY_BUDGET_BRL` não está definida
- **THEN** a configuração valida e o orçamento usado é 50

#### Scenario: Valor inválido
- **WHEN** `AI_MONTHLY_BUDGET_BRL=0` ou `abc`
- **THEN** a validação do env falha na inicialização com mensagem clara

### Requirement: Bloco IA da página de monitoramento
A página `/admin/monitoramento` SHALL mostrar, no bloco IA, chamadas, tokens, custo estimado em R$, orçamento, barra de
percentual e o alerta, com o texto "estimativa, não é a fatura do Google". O alerta SHALL ser comunicado por texto e
ícone, não só por cor, e anunciado por leitor de tela (`role="status"` ou `role="alert"`).

#### Scenario: Alerta de 80% visível e acessível
- **WHEN** `alertLevel = "warning"`
- **THEN** a página mostra mensagem de aviso em texto (ex.: "80% do orçamento usado"), com ícone, em região anunciável

#### Scenario: Estados de carregamento, erro e vazio
- **WHEN** a requisição está em andamento, falha, ou o mês não tem chamadas
- **THEN** a página mostra, respectivamente, esqueleto (`loading.tsx`), mensagem de erro com botão de tentar de novo, e estado vazio explicando que ainda não houve chamadas no mês

#### Scenario: Chamadas sem preço
- **WHEN** `unpricedCalls > 0`
- **THEN** a página mostra "inclui N chamadas sem preço conhecido" junto ao total
