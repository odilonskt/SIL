## ADDED Requirements

### Requirement: O Compose de desenvolvimento SHALL publicar portas apenas em loopback
Toda porta publicada em `docker-compose.yml` (Postgres, Redis, backend, frontend e o debugger `9229`) SHALL usar o
prefixo `127.0.0.1:`. Nenhuma porta SHALL ser publicada em `0.0.0.0`.

#### Scenario: Nenhuma porta em todas as interfaces
- **WHEN** o desenvolvedor roda `docker compose config --format json` e inspeciona `services.*.ports[*].host_ip`
- **THEN** todo item de `ports` tem `host_ip` igual a `127.0.0.1`

#### Scenario: Serviços continuam acessíveis do host
- **WHEN** o stack de dev está no ar e o desenvolvedor roda `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3001/api/v1/status` e abre `http://127.0.0.1:3000`
- **THEN** o backend responde 200 e o frontend responde 200

#### Scenario: Porta inacessível por outra interface
- **WHEN** o desenvolvedor lista as portas com `docker compose ps --format "{{.Name}} {{.Ports}}"`
- **THEN** nenhuma coluna de portas contém `0.0.0.0` nem `[::]`

### Requirement: O Redis SHALL exigir senha em todos os ambientes
O serviço `redis` de `docker-compose.yml` e o de `docker-compose.prod.yml` SHALL iniciar com `--requirepass` usando
`REDIS_PASSWORD`, SHALL falhar a subida quando a variável não estiver definida (`${REDIS_PASSWORD:?...}`), e o
healthcheck e o `REDIS_URL` do backend SHALL usar a senha sem imprimi-la em argumentos de linha de comando.

#### Scenario: Conexão sem senha recusada
- **WHEN** o desenvolvedor roda `docker compose exec redis redis-cli ping` sem `REDISCLI_AUTH`
- **THEN** a resposta contém `NOAUTH` (autenticação obrigatória)

#### Scenario: Backend conecta com senha
- **WHEN** o stack sobe e o desenvolvedor chama `GET /api/v1/status`
- **THEN** a resposta é 200 com `services.redis: "up"`

#### Scenario: Variável ausente barra a subida
- **WHEN** o desenvolvedor roda `docker compose config` sem `REDIS_PASSWORD` no ambiente nem no `.env` da raiz
- **THEN** o comando falha com a mensagem de variável obrigatória

### Requirement: Senhas de banco SHALL ser obrigatórias e sem valor padrão fraco
Os Compose de dev e de produção SHALL exigir a senha do Postgres por `${VAR:?mensagem}` (`DB_PASSWORD` em dev,
`POSTGRES_PASSWORD` em produção, inclusive dentro da `DATABASE_URL` do backend). Nenhum Compose, exemplo, script ou
documento SHALL conter senha fraca de exemplo como valor padrão utilizável, e `scripts/dev.sh` SHALL NOT imprimir a
senha do banco.

#### Scenario: Produção sem senha não sobe
- **WHEN** o operador roda `docker compose -f docker-compose.prod.yml config` sem `POSTGRES_PASSWORD`
- **THEN** o comando falha com mensagem de variável obrigatória

#### Scenario: Sem defaults fracos nos arquivos de configuração
- **WHEN** o desenvolvedor roda `grep -n -E ":-postgres\}|:-secret\}|admin:secret|postgres:postgres" docker-compose.yml docker-compose.prod.yml .env.production.example packages/backend/.env.example packages/backend/.env.docker.example scripts/dev.sh docs/DEPLOY.md docs/DOCKER.md docs/ENVIRONMENT_VARIABLES.md`
- **THEN** a saída é vazia

#### Scenario: Script de dev não vaza a senha
- **WHEN** o desenvolvedor roda `bash scripts/dev.sh docker` num ambiente de teste e captura a saída
- **THEN** a saída mostra host, porta e nome do banco e remete ao `.env` para a senha, e `grep -c -E "://[^ ]+:[^ ]+@" ` aplicado à saída capturada retorna 0

### Requirement: Em produção, somente o nginx SHALL publicar porta
O `docker-compose.prod.yml` SHALL publicar no host apenas `80` e `443`, do serviço `nginx`, que SHALL deixar de ser
opcional (sem `profiles`). `postgres`, `redis`, `backend` e `frontend` SHALL NOT ter `ports`, e a porta `9229`
SHALL NOT existir fora do compose de desenvolvimento.

#### Scenario: Só nginx publica porta
- **WHEN** o operador roda `docker compose -f docker-compose.prod.yml config --format json` (com as variáveis obrigatórias de teste) e lista `services.*.ports`
- **THEN** apenas o serviço `nginx` tem `ports`, e os valores publicados são exatamente `80` e `443`

#### Scenario: Nginx sobe sem profile
- **WHEN** o operador roda `docker compose -f docker-compose.prod.yml config --services`
- **THEN** a lista inclui `nginx` sem precisar de `--profile`

#### Scenario: Sem debugger fora de dev
- **WHEN** o desenvolvedor roda `grep -n 9229 docker-compose.prod.yml packages/backend/Dockerfile`
- **THEN** a saída é vazia (o `9229` aparece apenas em `docker-compose.yml`)

#### Scenario: Acesso direto ao backend de fora do stack é recusado
- **WHEN** o stack de produção está no ar e o operador tenta `curl -s -m 3 http://127.0.0.1:3001/api/v1/status` e `curl -s -m 3 http://127.0.0.1:5432`
- **THEN** ambos falham com conexão recusada, enquanto `docker compose -f docker-compose.prod.yml exec backend wget -qO- http://127.0.0.1:3001/api/v1/status` continua respondendo
