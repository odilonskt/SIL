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
- Todas as portas do Compose de dev (Postgres, Redis, backend `3001`, debugger `9229`, frontend `3000`, Mailpit)
  são publicadas só em `127.0.0.1`: outra máquina da rede (Wi-Fi, VPN, escritório) não as alcança. Para abrir o dev a
  outro dispositivo, use um `docker-compose.override.yml` local, não versionado.
- **Senhas obrigatórias.** O Compose exige `DB_PASSWORD` e `REDIS_PASSWORD` (sem valor padrão) no `.env` da raiz,
  que o Git ignora. `./scripts/dev.sh env` gera o `.env` com valores aleatórios em hex e cria `packages/backend/.env` e
  `packages/backend/.env.docker` com as mesmas senhas; só preenche o que falta, nunca sobrescreve. Sem o script:
  `printf 'DB_PASSWORD=%s\nREDIS_PASSWORD=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > .env`
  (hex, porque a senha entra em URLs; use as mesmas senhas nos `.env` do backend).
- O `.env.local` do backend não é mais usado (era o `env_file` do Compose): renomeie para `.env.docker`. O
  `.env.local` do frontend continua (convenção do Next).
- O Nest e o Prisma leem `packages/backend/.env`; variáveis já definidas no processo (ex.: pelo Compose) têm
  precedência.

## Rodar no host (recomendado para o dia a dia)

```bash
yarn install
./scripts/dev.sh env                                         # .env da raiz (senhas) e packages/backend/.env; ajuste JWT_SECRET, CREDENTIAL_ENCRYPTION_KEY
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
./scripts/dev.sh env                     # .env da raiz (senhas) e packages/backend/.env.docker; ajuste os segredos
docker compose up -d                     # REDIS_HOST_PORT=6380 docker compose up -d se a 6379 do host estiver ocupada
docker compose exec backend sh -c "cd packages/backend && npx prisma migrate deploy"
docker compose logs -f backend
```

O frontend só sobe depois do backend ficar `healthy` (healthcheck em `/api/v1/status`). Debugger do Node na porta `9229` (attach no VS Code). Shells: `docker compose exec backend sh`,
`docker compose exec postgres psql -U admin -d monorepo_db`,
`docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli'` (o Redis exige senha; sem ela, `NOAUTH`).

`docker compose down -v` **apaga o banco** (remove os volumes). Não use para "resolver" senha: veja abaixo.

### Volume do Postgres que já existe

A senha só vale em volume novo: o Postgres aplica `POSTGRES_PASSWORD` apenas ao inicializar um volume vazio. Quem já
tem o volume `postgres_data` (criado com a senha antiga) continua com ela mesmo após trocar `DB_PASSWORD`, e o backend
deixa de conectar. Em ordem de preferência:

1. Trocar a senha no banco (os dados ficam). Com o `.env` já gerado:
   ```bash
   docker compose up -d postgres
   NOVA=$(sed -n 's/^DB_PASSWORD=//p' .env | tail -n 1)
   printf "ALTER USER admin PASSWORD '%s';\n" "$NOVA" | docker compose exec -T postgres psql -U admin -d monorepo_db
   ```
2. Pôr no `.env` o valor antigo (`DB_PASSWORD=...`) **antes** de rodar `./scripts/dev.sh env`, que só preenche o que falta.
   Mantém a senha antiga, aceitável só porque o Postgres agora está em loopback.
3. Recriar o volume: **perde os dados de dev**. `docker compose down -v` só com a decisão do dono.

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
| `required variable DB_PASSWORD is missing a value` (ou `REDIS_PASSWORD`) | Falta o `.env` da raiz com as senhas | `./scripts/dev.sh env` |
| `password authentication failed` / `P1000` com o Compose no ar | Volume do Postgres antigo com outra senha | Seção "Volume do Postgres que já existe" |
| `NOAUTH Authentication required` do Redis | `REDIS_URL` sem a senha (ex.: `packages/backend/.env` antigo) | `REDIS_URL=redis://:<REDIS_PASSWORD>@127.0.0.1:6379`, com a senha do `.env` da raiz |
| `env file .../.env.docker not found` | `.env.docker` não criado (antes era `.env.local`) | `cp packages/backend/.env.docker.example packages/backend/.env.docker` |
| Frontend do Compose nunca sobe | Backend `unhealthy` | `docker compose logs backend`; o healthcheck chama `/api/v1/status` |
| `Cannot find module '.prisma/client'` | Client não gerado | `yarn --cwd packages/backend prisma:generate` |
| Porta `3000`/`3001` ocupada | Outro processo | `lsof -i :3001` (WSL) ou `netstat -ano \| findstr :3001` (Windows) |
| Mudança não aparece no build | Cache do Nx | `npx nx reset` |
