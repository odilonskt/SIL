## ADDED Requirements

### Requirement: A cota mensal da API é atômica e por usuário
`ApiKeyGuard` SHALL controlar `Plan.maxApiRequestsPerMonth` com um contador Redis `api-quota:<userId>:<AAAA-MM>` incrementado por `INCR` a cada requisição, somando todas as chaves do usuário, e SHALL recusar com 403 (mensagem atual) quando o valor passar do limite. O contador SHALL NOT depender de logs gravados depois da resposta.

#### Scenario: Rajada concorrente respeita o limite
- **WHEN** o limite do plano é 10 e 25 requisições simultâneas chegam com a mesma chave (Redis falso com `INCR` atômico)
- **THEN** exatamente 10 passam e 15 recebem 403

#### Scenario: Várias chaves dividem a mesma cota
- **WHEN** o usuário tem duas chaves, o limite é 10, e cada chave faz 10 requisições
- **THEN** as 10 primeiras no total passam e as demais recebem 403

#### Scenario: Log que falha não libera cota
- **WHEN** `ApiKeyUsageLogService.record` rejeita ou demora para gravar
- **THEN** o contador Redis continua incrementando e o limite é respeitado

#### Scenario: Plano sem limite
- **WHEN** `maxApiRequestsPerMonth` é `null`
- **THEN** o Redis não é consultado e a requisição passa

#### Scenario: Redis indisponível
- **WHEN** o cliente Redis lança erro no `INCR`
- **THEN** a resposta é 503, nunca a execução sem limite, e o erro é logado sem a chave de API

### Requirement: O contador é semeado do banco quando falta no Redis
Quando a chave Redis da cota não existir, `ApiKeyGuard` SHALL semeá-la com `SET NX EX` (expiração até o fim do mês mais um dia) usando a contagem de `ApiKeyRequestLog` do mês de todas as chaves do usuário, antes do `INCR`.

#### Scenario: Semeio depois de flush do Redis
- **WHEN** o Redis está vazio, o banco tem 90 logs do mês para o usuário e o limite é 100
- **THEN** as 10 requisições seguintes passam e a 11ª recebe 403

#### Scenario: Duas requisições semeiam ao mesmo tempo
- **WHEN** duas requisições encontram a chave ausente simultaneamente
- **THEN** só um `SET NX` grava o valor inicial, e as duas incrementam o mesmo contador

### Requirement: Cada chave tem escopos e rota sem escopo declarado é negada
`ApiKey` SHALL ter `scopes` (enum `ApiKeyScope`: `PRODUCTS_READ`, `AFFILIATE_LINKS_READ`, `ANALYTICS_READ`) com padrão igual a todos os escopos, e `POST /api-keys` SHALL aceitar `scopes` opcional. Cada controller de `public-api` SHALL declarar o escopo exigido, e `ApiKeyGuard` SHALL recusar com 403, registrando no log de uso, uma chave sem o escopo exigido ou uma rota sem escopo declarado.

#### Scenario: Chave só de produtos
- **WHEN** uma chave com `scopes = [PRODUCTS_READ]` chama `GET /public-api/analytics/stats`
- **THEN** a resposta é 403 e o log de uso da chave registra o 403

#### Scenario: Chave com o escopo
- **WHEN** a mesma chave chama `GET /public-api/products`
- **THEN** a resposta é 200

#### Scenario: Padrão preserva o acesso atual
- **WHEN** `POST /api-keys` é chamado sem `scopes`
- **THEN** a chave criada tem os três escopos, e chaves já existentes ficam com os três depois da migration

#### Scenario: Escopo inválido
- **WHEN** `POST /api-keys` recebe `scopes = ["ADMIN"]`
- **THEN** a validação do DTO responde 400

#### Scenario: Rota nova sem escopo
- **WHEN** um controller usa `ApiKeyGuard` sem declarar escopo
- **THEN** toda chave recebe 403 nessa rota

### Requirement: O número de chaves ativas por usuário é limitado
`ApiKeysService.create` SHALL recusar com 403 a criação de uma 11ª chave ativa (não revogada e sem `expiresAt` ou com `expiresAt` no futuro) para o mesmo usuário, fazendo a contagem e a criação na mesma transação, depois de bloquear a linha do usuário (`SELECT ... FOR UPDATE`).

#### Scenario: Décima primeira chave
- **WHEN** o usuário já tem 10 chaves ativas e cria mais uma
- **THEN** a resposta é 403 e nenhuma chave é criada

#### Scenario: Chaves revogadas e expiradas não contam
- **WHEN** o usuário tem 10 chaves, das quais 2 revogadas e 1 expirada
- **THEN** a criação de uma nova é aceita

#### Scenario: Criações simultâneas
- **WHEN** duas criações simultâneas do mesmo usuário partem de 9 chaves ativas
- **THEN** exatamente uma é aceita; a verificação no teste unitário é a ordem das chamadas (bloqueio da linha do usuário antes da contagem, ambos dentro da mesma `$transaction`)

### Requirement: A validade da chave precisa ser futura
`CreateApiKeyDto.expiresAt` SHALL, quando informado, ser uma data posterior ao instante da requisição; caso contrário a criação SHALL responder 400 sem gravar nada.

#### Scenario: Data no passado
- **WHEN** `POST /api-keys` recebe `expiresAt` de ontem
- **THEN** a resposta é 400 e `apiKey.create` não é chamado

#### Scenario: Data no futuro
- **WHEN** `expiresAt` é daqui a 30 dias
- **THEN** a chave é criada com essa validade

#### Scenario: Sem validade
- **WHEN** `expiresAt` não é informado
- **THEN** a chave é criada sem validade (`null`), como hoje
