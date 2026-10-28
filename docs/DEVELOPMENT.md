# Desenvolvimento

Guia único para rodar o projeto em desenvolvimento. Substitui `SETUP.md`, `GETTING_STARTED.md`, `RUN_PROJECT.md`,
`QUICK_COMMANDS.md` e `NX_GUIDE.md` (movidos para `archive/`). Deploy: [DEPLOY.md](DEPLOY.md). Variáveis:
[ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md).

## Pré-requisitos

- Node.js 22, Yarn 1 (`packageManager: yarn@1.22.22`), Git
- Docker Desktop (Windows: integração com o WSL ligada)

## Host ou Docker: qual hostname usar

| Onde o backend roda | Arquivo de env | PostgreSQL | Redis |
|---|---|---|---|
| No host (`yarn dev`) | `packages/backend/.env` (de `.env.example`) | `127.0.0.1:5433` (`POSTGRES_HOST_PORT`) | `127.0.0.1:6379` (Redis local ou `REDIS_HOST_PORT`) |
| Dentro do Compose | `packages/backend/.env.docker` (de `.env.docker.example`, `env_file` do serviço) | `postgres:5432` | `redis:6379` |

- No host use `127.0.0.1`, não `localhost`: no Windows `localhost` pode resolver para `::1` e o Prisma falha com `P1001`.
- `postgres`/`redis` só existem dentro da rede do Compose. Use a porta interna (`5432`, `6379`), não a publicada.
- Portas publicadas no host: `POSTGRES_HOST_PORT` (padrão `5433`) e `REDIS_HOST_PORT` (padrão `6379`), lidas do shell
  ou de um `.env` na raiz do repositório. Mudá-las não afeta a comunicação entre containers.
- O `.env.local` do backend não é mais usado (era o `env_file` do Compose): renomeie para `.env.docker`. O
  `.env.local` do frontend continua (convenção do Next).
- O Nest e o Prisma leem `packages/backend/.env`; variáveis já definidas no processo (ex.: pelo Compose) têm
  precedência.

## Rodar no host (recomendado para o dia a dia)

```bash
yarn install
cp packages/backend/.env.example packages/backend/.env      # ajuste JWT_SECRET, CREDENTIAL_ENCRYPTION_KEY
docker compose up -d postgres redis                          # só a infraestrutura (Redis local na 6379? use REDIS_HOST_PORT=6380 ou não suba o redis)
yarn --cwd packages/backend prisma:generate
cd packages/backend && npx prisma migrate deploy && cd -    # aplica migrations existentes, sem reset
yarn dev                                                     # backend :3001, frontend :3000
```

- API: `http://127.0.0.1:3001/api/v1` · health: `/api/v1/status` · Swagger: `http://127.0.0.1:3001/docs`
- Frontend: `http://localhost:3000`
- Gere segredos com `openssl rand -hex 32`.

## Rodar tudo no Docker

```bash
cp packages/backend/.env.docker.example packages/backend/.env.docker   # ajuste os segredos
docker compose up -d                     # REDIS_HOST_PORT=6380 docker compose up -d se a 6379 do host estiver ocupada
docker compose exec backend sh -c "cd packages/backend && npx prisma migrate deploy"
docker compose logs -f backend
```

O frontend só sobe depois do backend ficar `healthy` (healthcheck em `/api/v1/status`). Debugger do Node na porta `9229` (attach no VS Code). Shells: `docker compose exec backend sh`,
`docker compose exec postgres psql -U admin -d monorepo_db`, `docker compose exec redis redis-cli`.

`docker compose down -v` **apaga o banco** (remove os volumes).

## Comandos do dia a dia (raiz)

```bash
yarn dev | dev:backend | dev:frontend
yarn build | type-check | test | test:cov
yarn format
yarn db:migrate     # prisma migrate dev: cria migration nova a partir do schema
yarn db:studio      # Prisma Studio em :5555
yarn db:seed
yarn --cwd packages/backend prisma:generate   # depois de toda mudança no schema.prisma
```

`yarn lint` do backend roda com `--fix` e reescreve arquivos. Para só checar:
`yarn --cwd packages/backend lint:check` (usa o ESLint 8 do backend). No frontend, `yarn lint` já só confere. Não use
`npx eslint`: o npx resolve um caminho quebrado a partir do shim hoisted, e `yarn eslint` no backend pega o ESLint 9
da raiz, que não tem configuração para ele.

### Windows + WSL

O `node_modules` é instalado pelo Windows (inclui binários nativos), então rode yarn, eslint e jest no Windows
(PowerShell/terminal do VS Code). A partir do WSL: `cmd.exe /c "cd /d C:\caminho\do\repo && yarn ..."`. No WSL o
`/usr/bin/yarn` do Ubuntu é o pacote `cmdtest`, não o Yarn, e o resolver do `eslint-plugin-import` não carrega.
Não rode `yarn install` no WSL sobre o mesmo `node_modules`: isso troca os binários e quebra o lado Windows.

## Nx

O monorepo usa Yarn workspaces + Nx (`nx.json`); não há Turborepo. Os scripts da raiz delegam com
`nx run-many -t <target>`, que roda o script de mesmo nome em cada pacote. `build`, `test` e `type-check` usam cache
(`.nx/`); `dev` não. Para limpar o cache: `npx nx reset`.

## Troubleshooting

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| `P1001: Can't reach database server` no host | `localhost` → IPv6, ou Postgres parado | Use `127.0.0.1:5433`; `docker compose ps postgres` |
| Porta `6379` já em uso ao subir o Compose | Redis local no WSL/host | `REDIS_HOST_PORT=6380 docker compose up -d` (o backend no Compose continua em `redis:6379`) |
| `env file .../.env.docker not found` | `.env.docker` não criado (antes era `.env.local`) | `cp packages/backend/.env.docker.example packages/backend/.env.docker` |
| Frontend do Compose nunca sobe | Backend `unhealthy` | `docker compose logs backend`; o healthcheck chama `/api/v1/status` |
| `Cannot find module '.prisma/client'` | Client não gerado | `yarn --cwd packages/backend prisma:generate` |
| Porta `3000`/`3001` ocupada | Outro processo | `lsof -i :3001` (WSL) ou `netstat -ano \| findstr :3001` (Windows) |
| Mudança não aparece no build | Cache do Nx | `npx nx reset` |
