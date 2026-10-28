# Design

## Context

- O Nest carrega env via `ConfigModule.forRoot()` sem `envFilePath`, ou seja, lê `packages/backend/.env` do cwd. O Prisma (`prisma.config.ts`) usa `dotenv/config`, que também lê `.env`. Nenhum dos dois sobrescreve variáveis que já existem no processo.
- O Compose injeta `packages/backend/.env.local` via `env_file` e sobrescreve `DATABASE_URL`/`REDIS_URL` em `environment:`. Hoje `DATABASE_URL` usa `postgres:5433`, mas a porta interna é `5432`.
- O backend usa `setGlobalPrefix('api/v1', { exclude: ['docs'] })` e o health é `@Controller('status')`, então a rota real é `/api/v1/status`. O Compose de dev chama `/health`; o de prod, `/api/health`. Nenhum dos dois existe.
- A raiz não tem `.env` real; os únicos arquivos de env da raiz são exemplos. A interpolação do Compose lê `.env` da raiz se ele existir.
- Docker Compose v2.40 ignora `version:` e emite aviso.

## Goals / Non-Goals

**Goals:**
- `docker compose up` leva o stack até `healthy` sem editar arquivos versionados.
- Rodar o backend no host funciona copiando o exemplo, sem trocar hostnames à mão.

**Non-Goals:**
- Alterar a rota de health do backend ou criar um alias `/health`.
- Mudar o `.env` real de alguém. Na máquina atual, o `.env.local` existente é copiado para `.env.docker` e o original fica intacto.
- Corrigir os `*_CALLBACK_URL` de exemplo que não têm o prefixo `/api/v1` (Google, Facebook, Mercado Livre). Isso fica registrado como pendência.

## Decisions

- **Healthcheck do backend em `/api/v1/status`.** O endpoint já existe, é público e preserva o prefixo global. Alternativa descartada: excluir `health` do prefixo, que mudaria a API pública.
- **`pg_isready -U ${DB_USER:-admin} -d ${DB_NAME:-monorepo_db}`.** Os defaults batem com `POSTGRES_USER`/`POSTGRES_DB` do próprio serviço. Como está dentro de `CMD-SHELL` com `$` único, o Compose interpola no host; os mesmos defaults garantem consistência.
- **`DATABASE_URL` do Compose monta o banco com `${DB_NAME:-monorepo_db}`** em vez de `monorepo_db` fixo, para acompanhar `POSTGRES_DB`.
- **Renomear o `.env.local` do backend para `.env.docker`.** Torna explícito que o arquivo só vale dentro do Compose. Alternativa descartada: manter `.env.local`, que pelas convenções de Next/dotenv sugere "local do host" e foi exatamente o que causou a confusão. O `.env.local` do frontend continua (convenção do Next).
- **Portas do host via `${POSTGRES_HOST_PORT:-5433}` e `${REDIS_HOST_PORT:-6379}`.** Os defaults não mudam, então ninguém que dependa deles quebra. Quem já tem Redis local usa `REDIS_HOST_PORT=6380` (no shell ou num `.env` da raiz). Nesse caso o backend no host aponta para o Redis local em `127.0.0.1:6379`, ou para `127.0.0.1:6380` se quiser o do Compose. Alternativa descartada: default `6380`, que mudaria o comportamento de quem já usa o Redis do Compose a partir do host.
- **`both:add` vira `node scripts/both-add.js`.** O Yarn 1 só anexa argumentos ao fim do script, então não há como repassá-los aos dois `yarn add` com shell portável. O script Node usa `child_process.spawnSync('yarn', ['workspace', <nome>, 'add', ...args], { shell: true })` para cada workspace, sem dependências novas. Alternativa descartada: remover o script, o que perderia a finalidade.
- **`workspaces.packages: ["packages/*"]`.** `packages/` só contém `backend` e `frontend`, então as entradas explícitas eram duplicatas. O `nohoist` permanece.
- **Dedup do `.env.example`.** Para cada chave repetida, fica a ocorrência que reflete o código atual (callbacks com `/api/v1`) e no bloco temático mais lógico (Redis junto de banco/infra).

## Risks / Trade-offs

- [Quem já tem `packages/backend/.env.local` e roda o Compose vê erro de `env_file` ausente] → docs e `scripts/dev.sh` mandam copiar para `.env.docker`. O Compose falha com mensagem clara apontando o arquivo.
- [O bind mount `.:/app` expõe `packages/backend/.env` dentro do container, e o Nest o lê] → variáveis de `env_file`/`environment` têm precedência; só chaves ausentes em `.env.docker` vazam do `.env` do host. Isso fica documentado.

## Migration Plan

1. `cp packages/backend/.env.local packages/backend/.env.docker` e corrigir a porta do Postgres para `5432` (a do `environment:` do Compose já sobrescreve).
2. No `packages/backend/.env`, trocar `postgres`/`redis`/`localhost` por `127.0.0.1` nas portas publicadas.
3. Rollback: reverter o commit; o `.env.local` original continua existindo.
