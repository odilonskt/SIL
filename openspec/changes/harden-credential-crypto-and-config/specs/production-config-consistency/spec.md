## ADDED Requirements

### Requirement: A origem de CORS tem um único nome e é validada
O backend SHALL ler a lista de origens permitidas de `CORS_ORIGINS` (URLs `http(s)` sem caminho, separadas por vírgula), declarada em `config/env.schema.ts`, e `main.ts` SHALL usá-la em `enableCors`. `CORS_ORIGIN` e `FRONTEND_URL` SHALL NOT ser lidos como origem de CORS. Em produção, `CORS_ORIGINS` SHALL ser obrigatória, não pode conter `*` e, se `CORS_ORIGIN` estiver definida sem `CORS_ORIGINS`, o boot SHALL falhar com mensagem pedindo a renomeação.

#### Scenario: Lista de origens
- **WHEN** `CORS_ORIGINS=https://app.example.com,https://admin.example.com`
- **THEN** `enableCors` recebe `origin` igual a esse array de duas origens

#### Scenario: Produção sem CORS_ORIGINS
- **WHEN** `validateEnv` recebe `NODE_ENV=production` sem `CORS_ORIGINS`
- **THEN** lança erro citando `CORS_ORIGINS`

#### Scenario: Nome antigo em produção
- **WHEN** `validateEnv` recebe `NODE_ENV=production`, `CORS_ORIGIN` definida e `CORS_ORIGINS` ausente
- **THEN** o erro diz para renomear `CORS_ORIGIN` para `CORS_ORIGINS`

#### Scenario: Curinga recusado
- **WHEN** `CORS_ORIGINS=*` em qualquer ambiente
- **THEN** `validateEnv` lança erro, porque o CORS usa `credentials: true`

#### Scenario: Desenvolvimento sem a variável
- **WHEN** `NODE_ENV=development` sem `CORS_ORIGINS`
- **THEN** a origem permitida é `http://localhost:3000`

#### Scenario: Nenhum arquivo cita o nome antigo
- **WHEN** se executa `grep -rnE "CORS_ORIGIN\b" docker-compose.yml docker-compose.prod.yml .env.example .env.production.example packages/backend/.env.example packages/backend/.env.docker.example docs packages/backend/src SECURITY.md`
- **THEN** o único resultado possível é a mensagem de renomeação em `env.schema.ts`

### Requirement: Em produção o schema exige todas as variáveis de que o backend depende
Com `NODE_ENV=production`, `validateEnv` SHALL exigir `REDIS_URL`, `FRONTEND_URL`, `API_BASE_URL`, `CORS_ORIGINS` e `CREDENTIAL_ENCRYPTION_KEY` (além de `DATABASE_URL` e `JWT_SECRET`, já obrigatórias), reportando todas as ausentes de uma vez e citando só nomes. Fora de produção SHALL NOT passar a exigir nenhuma delas.

#### Scenario: Várias ausentes
- **WHEN** `validateEnv` recebe `NODE_ENV=production` apenas com `DATABASE_URL` e `JWT_SECRET`
- **THEN** o erro lista `REDIS_URL`, `FRONTEND_URL`, `API_BASE_URL`, `CORS_ORIGINS` e `CREDENTIAL_ENCRYPTION_KEY`

#### Scenario: Conjunto completo
- **WHEN** todas estão presentes e válidas
- **THEN** a validação passa

#### Scenario: Desenvolvimento e testes intactos
- **WHEN** `validateEnv` recebe só `DATABASE_URL` e `JWT_SECRET` com `NODE_ENV=development` ou `test`
- **THEN** passa, como hoje

### Requirement: Compose de produção e exemplos trazem as variáveis exigidas
O `backend.environment` de `docker-compose.prod.yml` SHALL passar `CREDENTIAL_ENCRYPTION_KEY`, `FRONTEND_URL`, `API_BASE_URL` e `CORS_ORIGINS` (e `REDIS_URL`, conforme `fix-prod-compose-runtime`), as quatro primeiras como `${VAR:?mensagem}` sem valor padrão.

#### Scenario: Compose resolve com todas as variáveis
- **WHEN** se roda `docker compose -f docker-compose.prod.yml config --format json` com as variáveis definidas em um `.env` temporário de teste
- **THEN** `services.backend.environment` contém `CREDENTIAL_ENCRYPTION_KEY`, `FRONTEND_URL`, `API_BASE_URL` e `CORS_ORIGINS`

#### Scenario: Compose recusa subir sem a chave
- **WHEN** se roda `docker compose -f docker-compose.prod.yml config` sem `CREDENTIAL_ENCRYPTION_KEY`
- **THEN** sai com erro cuja mensagem cita a variável

### Requirement: Os exemplos de ambiente listam as variáveis exigidas, sem segredo
Cada arquivo `.env*.example` de backend (`.env.example` da raiz, `.env.production.example`, `packages/backend/.env.example`, `packages/backend/.env.docker.example`) SHALL listar os cinco nomes, sem valor real: `CREDENTIAL_ENCRYPTION_KEY` vazia e com o comando de geração (`openssl rand -hex 32`) em comentário.

#### Scenario: Exemplos completos
- **WHEN** se executa `grep -c -E "^(CREDENTIAL_ENCRYPTION_KEY|FRONTEND_URL|API_BASE_URL|CORS_ORIGINS|REDIS_URL)=" ` em cada um dos quatro exemplos
- **THEN** cada um retorna 5

#### Scenario: Exemplo sem segredo
- **WHEN** se executa `gitleaks dir` sobre os quatro exemplos
- **THEN** sai com código 0 e `CREDENTIAL_ENCRYPTION_KEY` está vazia em todos
