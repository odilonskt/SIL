# Spec Delta

## Purpose

A geração de texto por IA consome a chave de API da plataforma; só usuário com conta ativa pode usá-la, com limite
por minuto por usuário e cota mensal por plano. FREE tem uma cota pequena (10 por mês); planos pagos têm 100.

## ADDED Requirements

### Requirement: IA exige conta ativa, sem o guard de apiEnabled
`POST /content-templates/ai-generate` SHALL NOT usar `PlanFeatureGuard` (`apiEnabled`), porque ele bloquearia FREE e STARTER com 403 e tornaria inalcançável a cota FREE. A rota SHALL chamar `PlanAccessService.assertCanGenerateAi(userId)`, que SHALL verificar apenas conta ativa, cota mensal e limite por minuto, e SHALL responder 403 (sem conta ativa ou cota esgotada) ou 429 (limite por minuto) sem chamar a API da Anthropic.

#### Scenario: FREE gera dentro da cota
- **WHEN** um usuário FREE ativo com menos de 10 gerações no mês chama `POST /content-templates/ai-generate` com um produto aprovado
- **THEN** a resposta é 200 com `{ content }`

#### Scenario: Conta sem acesso
- **WHEN** um usuário sem conta ativa (ou sem assinatura válida) chama a rota
- **THEN** a resposta é 403 e `client.messages.create` não é chamado

#### Scenario: Rota sem o guard de apiEnabled
- **WHEN** os metadados de guards do handler `generateAiCopy` são lidos em teste
- **THEN** `PlanFeatureGuard` não está entre eles

### Requirement: Limite por minuto por usuário, independente de IP
Uma mesma conta SHALL poder fazer no máximo 5 gerações por minuto, contadas por `userId` (não por IP) nas linhas de `AiGeneration` dos últimos 60 s, inclusive as com `cached = true`. Acima disso SHALL receber 429 sem chamar a API da Anthropic, sem afetar outra conta do mesmo IP. O valor SHALL vir de `AI_MAX_GENERATIONS_PER_MINUTE` em `config/env.schema.ts` (Zod, inteiro mínimo 1, padrão 5), nunca de constante no serviço.

#### Scenario: Sexta geração no minuto
- **WHEN** o mesmo usuário faz 6 chamadas bem-sucedidas em 60 s
- **THEN** a sexta responde 429 e `client.messages.create` foi chamado no máximo 5 vezes

#### Scenario: Cache hit conta no minuto
- **WHEN** o usuário já tem 5 linhas de `AiGeneration` nos últimos 60 s, sendo algumas com `cached = true`, e chama a rota
- **THEN** a resposta é 429

#### Scenario: Outro usuário no mesmo IP
- **WHEN** o usuário A esgotou o limite do minuto e o usuário B, do mesmo IP, chama a rota
- **THEN** a chamada de B não responde 429

#### Scenario: Valor vem do ambiente
- **WHEN** `AI_MAX_GENERATIONS_PER_MINUTE=2` e o mesmo usuário faz 3 chamadas em 60 s
- **THEN** a terceira responde 429; com a variável ausente, o limite efetivo é 5

### Requirement: Cota mensal por plano via PlanAccessService
`PlanAccessService.assertCanGenerateAi(userId)` SHALL contar as linhas de `AiGeneration` do mês corrente com `cached = false` e responder 403 quando a contagem alcança `Plan.maxAiGenerationsPerMonth`. O valor SHALL vir da coluna (migration e seed), nunca de constante em serviço: FREE 10 e todos os demais planos 100 (inclui ENTERPRISE e ciclos anuais). Nenhum outro código SHALL consultar `Subscription` ou `Plan` para essa regra.

#### Scenario: FREE esgota a cota
- **WHEN** um usuário FREE já tem 10 linhas com `cached = false` neste mês e chama a rota
- **THEN** a resposta é 403, `client.messages.create` não é chamado e nenhuma linha nova é gravada (a 11ª chamada do mês falha)

#### Scenario: Plano pago
- **WHEN** um usuário de plano pago (inclui ENTERPRISE e ciclo anual) tem 99 linhas com `cached = false` no mês e chama a rota
- **THEN** a resposta é 200; com 100 linhas, a chamada seguinte responde 403

#### Scenario: Cache hit não consome cota
- **WHEN** uma geração é servida do cache e grava a linha com `cached = true`
- **THEN** a contagem de cota do mês (`cached = false`) não muda

#### Scenario: Virada do mês
- **WHEN** as linhas de uso são do mês anterior
- **THEN** a contagem do mês corrente é 0 e a geração é permitida

### Requirement: Registro de uso sem dados pessoais
Cada geração bem-sucedida SHALL gravar uma linha em `AiGeneration` com `cached = false`; um cache hit (de `limitar-ia-conteudo`) SHALL gravar com `cached = true` e SHALL NOT consumir cota; chamada que falha SHALL NOT gravar linha. A linha SHALL conter só `id`, `userId`, `productId`, `cached` e `createdAt`.

#### Scenario: Falha do provedor
- **WHEN** `client.messages.create` lança erro
- **THEN** nenhuma linha é gravada em `AiGeneration`

#### Scenario: Registro do uso
- **WHEN** uma geração termina com sucesso
- **THEN** exatamente uma linha é gravada em `AiGeneration` com `userId` do solicitante, `productId`, `cached = false` e a data atual, sem prompt, texto, IP nem user-agent

### Requirement: Coluna de cota, tabela de uso e migration própria
`Plan` SHALL ter `maxAiGenerationsPerMonth Int` e o schema SHALL ter `AiGeneration` (`id`, `userId` com cascade, `productId` opcional, `cached` padrão false, `createdAt`, índice `userId`+`createdAt`), entregues pela migration já criada `20261103000000_ai_generation_quota` (só IA). O `DEFAULT 30` da coluna é só fallback técnico; os valores efetivos vêm do backfill e do `prisma/seed.ts`, que SHALL declarar o valor de cada plano.

#### Scenario: Migração
- **WHEN** `prisma migrate deploy` roda sobre um banco com planos
- **THEN** `select "tier", "maxAiGenerationsPerMonth" from "Plan"` devolve 10 para FREE e 100 para os demais, e a tabela `AiGeneration` existe com índice em (`userId`, `createdAt`) e coluna `cached`

#### Scenario: Seed
- **WHEN** `prisma/seed.ts` roda
- **THEN** cada plano tem `maxAiGenerationsPerMonth` 10 (FREE) ou 100 (demais), e rodar de novo não altera nada

### Requirement: Contrato existente do endpoint
A rota SHALL continuar autenticada por JWT, aceitar `{ productId }` (UUID), responder 404 para produto inexistente ou não aprovado e 400 quando `ANTHROPIC_API_KEY` não está configurada, sem mudança de formato de resposta.

#### Scenario: Produto não aprovado
- **WHEN** o usuário com acesso chama a rota para um produto `PENDING`
- **THEN** a resposta é 404, a API da Anthropic não é chamada e nenhuma cota é consumida

### Requirement: Trava de concorrência por usuário
`AiContentService` SHALL manter uma trava em memória por `userId`: enquanto uma geração do usuário está em andamento, outra chamada do mesmo usuário SHALL receber 429 sem chamar a API da Anthropic. A trava SHALL ser liberada em `finally`, mesmo quando o provedor falha, a cota estoura (403) ou o registro de uso falha. Limite documentado: vale por instância, sem lock distribuído (até 1 geração extra por instância).

#### Scenario: Duas gerações simultâneas
- **WHEN** o mesmo usuário dispara duas chamadas sem esperar a primeira terminar
- **THEN** a segunda responde 429 e `client.messages.create` foi chamado uma única vez

#### Scenario: Trava liberada após falha do provedor
- **WHEN** a geração falha porque `client.messages.create` lança erro e o mesmo usuário chama a rota de novo
- **THEN** a nova chamada não responde 429 por causa da trava

#### Scenario: Trava liberada após cota estourada
- **WHEN** `assertCanGenerateAi` lança 403 por cota esgotada e o usuário chama a rota de novo
- **THEN** a segunda chamada chega até `assertCanGenerateAi` (não recebe 429 da trava)

#### Scenario: Usuários diferentes não se bloqueiam
- **WHEN** o usuário A tem uma geração em andamento e o usuário B chama a rota
- **THEN** a chamada de B não responde 429 por causa da trava

### Requirement: Cliente do provedor com timeout e sem retentativas
O cliente da Anthropic SHALL ser criado com `timeout` de 20000 ms e `maxRetries` 0, para que uma geração lenta ou falha não segure a trava nem gaste a chave da plataforma com retentativas automáticas.

#### Scenario: Opções do cliente
- **WHEN** o cliente da Anthropic é construído em teste (SDK simulado)
- **THEN** o construtor recebe `timeout: 20000` e `maxRetries: 0`

### Requirement: Entrada truncada no prompt
O `name` do produto SHALL ser truncado em 500 caracteres e a `description` em 2000 caracteres antes de entrarem no prompt enviado ao provedor.

#### Scenario: Texto longo
- **WHEN** o produto tem `name` com 600 caracteres e `description` com 5000
- **THEN** o prompt enviado a `client.messages.create` contém no máximo 500 caracteres do nome e 2000 da descrição

#### Scenario: Texto curto
- **WHEN** o produto tem `name` e `description` abaixo dos limites
- **THEN** o prompt os contém inteiros

### Requirement: Indisponibilidade sem vazar configuração
Quando a geração está indisponível por configuração (chave ausente ou inválida), a resposta SHALL ser 400 com a mensagem genérica "Serviço de geração indisponível no momento", sem citar nome de variável de ambiente nem trecho de chave. O detalhe SHALL ir só para o log do servidor.

#### Scenario: Chave ausente
- **WHEN** `ANTHROPIC_API_KEY` não está configurada e um usuário com acesso chama a rota
- **THEN** a resposta é 400 com a mensagem "Serviço de geração indisponível no momento", sem `ANTHROPIC_API_KEY` no corpo, e o log do servidor registra o motivo

### Requirement: Mês corrente em UTC
O início do mês usado na cota mensal SHALL ser calculado em UTC, independente do fuso do servidor.

#### Scenario: Virada em UTC
- **WHEN** o relógio está em 2026-03-31T23:30:00Z e o servidor roda em fuso diferente de UTC
- **THEN** o início do mês corrente é 2026-03-01T00:00:00Z e as linhas de abril não entram na contagem de março

### Requirement: Falha no registro de uso não perde a geração
Se `recordAiGeneration` falhar depois de o provedor responder com sucesso, `AiContentService` SHALL devolver o texto gerado (200), SHALL logar o erro sem PII (sem prompt, texto gerado, IP, e-mail ou user-agent) e a geração SHALL NOT contar na cota, pois nenhuma linha foi gravada. Limitação aceita: gerar e registrar não são atômicos, então uma falha do banco concede uma geração gratuita; fica junto ao item adiado de atomicidade (design.md, seção Risks).

#### Scenario: Falha ao gravar o uso
- **WHEN** `client.messages.create` tem sucesso e `recordAiGeneration` lança erro
- **THEN** a resposta é 200 com `{ content }`, o log de erro não contém prompt, texto gerado nem dados pessoais, e nenhuma linha de `AiGeneration` existe para a chamada
