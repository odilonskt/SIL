# Spec Delta

## Purpose

Define como o projeto sobe em desenvolvimento, tanto no host quanto via Docker Compose: conectividade entre serviços, healthchecks, papel de cada arquivo de env e portas publicadas no host.

## ADDED Requirements

### Requirement: Comunicação entre containers usa portas internas
Dentro da rede do Compose, o backend SHALL acessar o PostgreSQL em `postgres:5432` e o Redis em `redis:6379`, independentemente das portas publicadas no host.

#### Scenario: Backend conecta ao Postgres no Compose
- **WHEN** o stack sobe com `docker compose up` usando os defaults
- **THEN** o backend conecta ao banco `postgres:5432` e executa as migrations sem erro de conexão

#### Scenario: Porta do host alterada
- **WHEN** a porta publicada do Postgres ou do Redis é alterada por variável de ambiente
- **THEN** a conexão entre containers continua funcionando sem nenhuma outra alteração

### Requirement: Execução no host usa IPv4 explícito
Os exemplos de env destinados à execução fora do Docker SHALL usar `127.0.0.1` nas URLs de PostgreSQL e Redis, para que a conexão não dependa de `localhost` resolver para IPv4.

#### Scenario: Backend no host em Windows
- **WHEN** o desenvolvedor copia `packages/backend/.env.example` para `.env`, sobe Postgres e Redis via Compose e roda o backend no host
- **THEN** o Prisma conecta ao banco sem erro `P1001`, mesmo que `localhost` resolva para `::1`

### Requirement: Cada arquivo de env do backend tem um único papel
O backend SHALL usar `packages/backend/.env` para execução no host e `packages/backend/.env.docker` como `env_file` do Compose. Cada um SHALL ter um exemplo versionado com hosts e portas compatíveis com o seu papel, e nenhum exemplo SHALL definir a mesma chave duas vezes.

#### Scenario: Exemplo do host
- **WHEN** o desenvolvedor lê `packages/backend/.env.example`
- **THEN** as URLs de banco e Redis apontam para `127.0.0.1` nas portas publicadas pelo Compose, e cada chave aparece uma única vez

#### Scenario: Exemplo do Docker
- **WHEN** o desenvolvedor lê `packages/backend/.env.docker.example`
- **THEN** as URLs de banco e Redis usam os hostnames `postgres:5432` e `redis:6379`

#### Scenario: Arquivo real não versionado
- **WHEN** o desenvolvedor cria `packages/backend/.env.docker`
- **THEN** o git o ignora

### Requirement: Healthchecks refletem o estado real dos serviços
O healthcheck do Postgres SHALL consultar o banco configurado, e o do backend SHALL chamar uma rota que existe e responde 200 sem autenticação, tanto no Compose de desenvolvimento quanto no de produção.

#### Scenario: Postgres saudável sem erro no log
- **WHEN** o container do Postgres está pronto
- **THEN** ele fica `healthy` e o log não registra `database "<usuario>" does not exist`

#### Scenario: Backend saudável libera o frontend
- **WHEN** o backend termina de iniciar no Compose
- **THEN** o container fica `healthy` e o frontend, que depende dele, sobe

### Requirement: Portas publicadas no host são configuráveis
As portas do host para Postgres e Redis SHALL ser configuráveis por variáveis (`POSTGRES_HOST_PORT`, `REDIS_HOST_PORT`), com os mesmos defaults de hoje (`5433` e `6379`).

#### Scenario: Redis local já ocupa 6379
- **WHEN** o desenvolvedor sobe o Compose com `REDIS_HOST_PORT=6380`
- **THEN** o Redis do Compose é publicado em `6380`, não há conflito com o Redis local e o backend no Compose continua usando `redis:6379`

### Requirement: Scripts do monorepo funcionam em qualquer sistema operacional
Os scripts da raiz que recebem argumentos SHALL funcionar com Yarn 1 em Windows, Linux e macOS, e os workspaces SHALL ser declarados sem entradas redundantes.

#### Scenario: Adicionar dependência aos dois pacotes
- **WHEN** o desenvolvedor roda `yarn both:add <pacote>`
- **THEN** o pacote é adicionado ao backend e ao frontend

#### Scenario: Sem pacote informado
- **WHEN** o desenvolvedor roda `yarn both:add` sem argumentos
- **THEN** o comando falha com uma mensagem de uso e não altera nenhum `package.json`
