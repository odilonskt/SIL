## ADDED Requirements

### Requirement: O build de produção do frontend embute a URL pública da API
O estágio `builder` de `packages/frontend/Dockerfile` SHALL declarar `ARG NEXT_PUBLIC_API_URL` e
`ARG NEXT_PUBLIC_ENV`, e SHALL exportá-los como `ENV` antes de `yarn build`, para que o valor passado em
`docker-compose.prod.yml` (`frontend.build.args`) seja embutido no bundle gerado pelo Next.js. O valor de
`NEXT_PUBLIC_API_URL` usado nos defaults e exemplos SHALL ser apenas a origem da API (sem sufixo `/api`), porque
`packages/frontend/src/lib/api.ts` já acrescenta `/api/v1`.

#### Scenario: Build args chegam ao bundle do cliente
- **WHEN** o desenvolvedor roda `docker build -f packages/frontend/Dockerfile --target builder --build-arg NEXT_PUBLIC_API_URL=https://api.example.test -t frontend-builder-test .` e depois `docker run --rm frontend-builder-test grep -rl "api.example.test" packages/frontend/.next/static`
- **THEN** o `grep` encontra pelo menos um arquivo (hoje não encontra nenhum)

#### Scenario: Default não duplica `/api`
- **WHEN** o desenvolvedor roda `docker compose -f docker-compose.prod.yml config | grep -n "NEXT_PUBLIC_API_URL"`
- **THEN** nenhuma ocorrência termina em `/api` (a base já ganha `/api/v1` em `lib/api.ts`)

### Requirement: Uploads de avatar sobrevivem a recriações do container
`docker-compose.prod.yml` SHALL declarar um volume nomeado montado em `/app/packages/backend/uploads` no serviço
`backend`, para que os arquivos gravados por `avatar-storage.service.ts` (`process.cwd()/uploads/avatars`, com
`WORKDIR /app/packages/backend` sendo `process.cwd()` em produção) persistam entre `docker compose up --build` e
recriações do container.

#### Scenario: Volume de uploads declarado
- **WHEN** o desenvolvedor roda `docker compose -f docker-compose.prod.yml config | grep -n uploads`
- **THEN** aparece um volume nomeado montado em `/app/packages/backend/uploads` no serviço `backend`

### Requirement: Backup e restauração do Postgres são testáveis
O repositório SHALL ter um comando de backup (`pg_dump`) e um de restauração (`pg_restore`) do banco de produção,
executável via script ou alvo de `make`, documentado em `docs/DEPLOY.md`. O roteiro de teste do comando SHALL usar um
banco descartável, nunca o banco de produção.

#### Scenario: Backup e restore fazem round-trip num banco descartável
- **WHEN** o desenvolvedor cria um banco de teste descartável, roda o comando de backup contra ele e depois o
  comando de restauração num segundo banco descartável vazio
- **THEN** o segundo banco fica com o mesmo schema e dados do primeiro, e ambos os comandos saem com código 0

### Requirement: O backend novo só recebe tráfego após a migração ter sucesso
`docker-compose.prod.yml` SHALL declarar um serviço `migrate` que roda `prisma migrate deploy` contra o mesmo
`DATABASE_URL` do backend e depende de `postgres` saudável; o serviço `backend` SHALL depender de
`migrate: condition: service_completed_successfully`. `scripts/prod.sh` SHALL propagar a falha da migração como
código de saída diferente de zero, sem usar `sleep` fixo como garantia de prontidão do banco.

#### Scenario: Compose não inicia o backend se a migração falhar
- **WHEN** a migração do serviço `migrate` termina com código diferente de zero (ex.: SQL inválido)
- **THEN** `docker compose -f docker-compose.prod.yml up -d` também termina com código diferente de zero e o
  serviço `backend` não é iniciado

#### Scenario: `scripts/prod.sh docker:up` propaga a falha
- **WHEN** `docker-compose -f docker-compose.prod.yml up -d` falha por causa da migração
- **THEN** `scripts/prod.sh docker:up` termina com código de saída diferente de zero (via `set -e`), sem imprimir
  "Aplicação pronta em produção!"

#### Scenario: Migração bem-sucedida libera o backend
- **WHEN** a migração do serviço `migrate` termina com código 0
- **THEN** o serviço `backend` inicia normalmente e `docker compose ps` mostra `migrate` como `exited (0)`
