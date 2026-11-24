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
