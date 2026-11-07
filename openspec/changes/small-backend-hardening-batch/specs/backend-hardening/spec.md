## ADDED Requirements

### Requirement: Variáveis documentadas são lidas pelo schema e usadas
`JWT_EXPIRATION`, `LOG_LEVEL` e `PORT` SHALL ser declaradas em `env.schema.ts` com padrão (`7d`, `info`, `3001`) e
SHALL ser a única fonte desses valores no código. Valores inválidos SHALL falhar a validação no startup.

#### Scenario: Expiração do JWT customizada
- **WHEN** `JWT_EXPIRATION=1h` e um usuário faz login
- **THEN** o JWT emitido expira em 1 hora, a `Session.expiresAt` e o `maxAge` do cookie correspondem a 1 hora

#### Scenario: Padrão preservado
- **WHEN** `JWT_EXPIRATION` não está definida
- **THEN** o JWT, a sessão e o cookie expiram em 7 dias

#### Scenario: Valor inválido
- **WHEN** `JWT_EXPIRATION=abc`, `LOG_LEVEL=loud` ou `PORT=0`
- **THEN** `validateEnv` lança com a variável no erro

#### Scenario: Nível de log
- **WHEN** `LOG_LEVEL=warn`
- **THEN** o logger do Nest emite só `error`, `fatal` e `warn`

### Requirement: Exemplos e documentação batem com o schema
Cada variável do schema citada nesta change SHALL aparecer em `docs/ENVIRONMENT_VARIABLES.md` e nos `.env*.example`
relevantes; o compose SHALL NOT repassar `APP_PORT` ao container.

#### Scenario: AI_MAX_GENERATIONS_PER_MINUTE nos exemplos
- **WHEN** `grep -r AI_MAX_GENERATIONS_PER_MINUTE .env* packages/backend/.env* docs/ENVIRONMENT_VARIABLES.md`
- **THEN** há ocorrência em `.env.example`, `.env.production.example`, `packages/backend/.env.example` e `packages/backend/.env.docker.example`

### Requirement: forgot-password não revela se o e-mail existe pela latência
`AuthService.forgotPassword` SHALL responder logo após a busca do usuário nos dois caminhos, devolvendo a mesma
mensagem. A transação do token, o enfileiramento do e-mail e o audit log SHALL rodar em segundo plano, e uma falha
neles SHALL só ser logada, sem alterar a resposta.

#### Scenario: Trabalho lento não atrasa a resposta
- **WHEN** a transação do token e o `MailService` nunca terminam e o e-mail existe e está ativo
- **THEN** `forgotPassword` resolve com a mensagem genérica

#### Scenario: Mesma resposta nos dois caminhos
- **WHEN** o e-mail não existe, está inativo ou existe
- **THEN** a resposta é idêntica e o número de operações aguardadas antes dela é o mesmo (uma busca)

#### Scenario: Falha em segundo plano
- **WHEN** a transação ou o envio rejeita
- **THEN** a resposta é a mesma, o erro é logado e nenhuma rejeição fica sem tratamento

### Requirement: Health check reutiliza o cliente Redis
`HealthService` SHALL manter um único cliente Redis entre sondagens (sem `new Redis` por chamada), fechá-lo no
shutdown, e refletir falha do Redis como `degraded` sem lançar.

#### Scenario: Várias sondagens, um cliente
- **WHEN** 3 sondagens rodam com intervalo maior que o cache (5 s)
- **THEN** só um cliente Redis é criado e cada sondagem faz um `ping`

#### Scenario: Redis fora
- **WHEN** o `ping` falha
- **THEN** o relatório é `degraded` com `services.redis: "down"` e o serviço volta a `up` quando o Redis volta

#### Scenario: Shutdown
- **WHEN** o módulo é destruído
- **THEN** o cliente Redis é desconectado
