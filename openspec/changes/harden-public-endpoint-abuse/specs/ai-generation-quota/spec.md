# Spec Delta

## Purpose

A geração de texto por IA consome a chave de API da plataforma; só quem tem plano com acesso pode usá-la, com limite
por minuto por usuário e cota mensal por plano.

## ADDED Requirements

### Requirement: IA exige plano com acesso
`POST /content-templates/ai-generate` SHALL usar `PlanFeatureGuard` (assinatura ativa e válida em plano com `apiEnabled`) e SHALL responder 403 sem chamar a API da Anthropic quando o usuário não tem esse acesso.

#### Scenario: Plano sem acesso
- **WHEN** um usuário com plano FREE (ou sem assinatura ativa) chama `POST /content-templates/ai-generate`
- **THEN** a resposta é 403 e `client.messages.create` não é chamado

#### Scenario: Plano com acesso
- **WHEN** um usuário com assinatura ativa em plano com `apiEnabled` e cota disponível chama a rota com um produto aprovado
- **THEN** a resposta é 200 com `{ content }`

### Requirement: Limite por minuto por usuário, independente de IP
Uma mesma conta SHALL poder gerar no máximo 5 textos por minuto (constante `AI_MAX_GENERATIONS_PER_MINUTE`); acima disso SHALL receber 429 sem chamar a API da Anthropic. O limite SHALL ser contado por `userId`, não por IP, e SHALL NOT afetar outra conta que compartilhe o mesmo IP.

#### Scenario: Sexta geração no minuto
- **WHEN** o mesmo usuário faz 6 chamadas bem-sucedidas em 60 s
- **THEN** a sexta responde 429 e `client.messages.create` foi chamado 5 vezes

#### Scenario: Outro usuário no mesmo IP
- **WHEN** o usuário A esgotou o limite do minuto e o usuário B, do mesmo IP, chama a rota
- **THEN** a chamada de B não responde 429

### Requirement: Cota mensal por plano via PlanAccessService
`PlanAccessService` SHALL expor `assertCanGenerateAi(userId)` que conta as linhas de `AiGeneration` do usuário no mês corrente e responde 403 com mensagem de limite atingido quando a contagem alcança `Plan.maxAiGenerationsPerMonth`. Cada geração bem-sucedida SHALL gravar uma linha em `AiGeneration`; uma chamada que falha SHALL NOT consumir cota. Nenhum outro código SHALL consultar `Subscription` ou `Plan` para essa regra.

#### Scenario: Cota esgotada
- **WHEN** o usuário já tem `maxAiGenerationsPerMonth` linhas em `AiGeneration` neste mês e chama a rota
- **THEN** a resposta é 403, `client.messages.create` não é chamado e nenhuma linha nova é gravada

#### Scenario: Virada do mês
- **WHEN** as linhas de uso são do mês anterior
- **THEN** a contagem do mês corrente é 0 e a geração é permitida

#### Scenario: Falha do provedor
- **WHEN** `client.messages.create` lança erro
- **THEN** nenhuma linha é gravada em `AiGeneration`

#### Scenario: Registro do uso
- **WHEN** uma geração termina com sucesso
- **THEN** exatamente uma linha é gravada em `AiGeneration` com o `userId` do solicitante e a data atual

### Requirement: Coluna de cota no plano e migração segura
`Plan` SHALL ter `maxAiGenerationsPerMonth Int` com padrão 30, aplicado por migration nova a planos existentes, e o `prisma/seed.ts` SHALL declarar o valor para cada plano.

#### Scenario: Migração
- **WHEN** `prisma migrate deploy` roda sobre um banco com planos
- **THEN** `select min("maxAiGenerationsPerMonth") from "Plan"` devolve um número maior que 0 e a tabela `AiGeneration` existe com índice em (`userId`, `createdAt`)

### Requirement: Contrato existente do endpoint
A rota SHALL continuar autenticada por JWT, aceitar `{ productId }` (UUID), responder 404 para produto inexistente ou não aprovado e 400 quando `ANTHROPIC_API_KEY` não está configurada, sem mudança de formato de resposta.

#### Scenario: Produto não aprovado
- **WHEN** o usuário com acesso chama a rota para um produto `PENDING`
- **THEN** a resposta é 404, a API da Anthropic não é chamada e nenhuma cota é consumida
