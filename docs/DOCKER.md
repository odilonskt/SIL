# Docker Setup for Projeto Feedback Pro

Complete Docker and Docker Compose configuration for local development with NX monorepo.

## Quick Start

### Prerequisites
- Docker Desktop installed (Windows, macOS, or Linux)
- At least 4GB RAM allocated to Docker
- Ports 3000, 3001, 9229, 5433, 6379 free on the host (5433/6379 are configurable, see below). They are all published
  on `127.0.0.1` only, so other machines on the same network cannot reach them

### Start Everything

```bash
# Passwords are required (no defaults): this creates the root .env (git-ignored) with random DB_PASSWORD and
# REDIS_PASSWORD, and packages/backend/.env.docker (service hostnames, internal ports) with the same passwords.
# It only fills in what is missing and never overwrites. Review the other secrets in .env.docker.
./scripts/dev.sh env

# Start all services (backend, frontend, postgres, redis)
docker compose up -d

# Follow logs
docker compose logs -f

# Stop everything
docker compose down
```

### Access Services

| Service | URL | Port |
|---------|-----|------|
| Frontend | http://localhost:3000 | 3000 |
| Backend API | http://localhost:3001 | 3001 |
| Node debugger | 127.0.0.1:9229 | 9229 |
| PostgreSQL | 127.0.0.1:5433 (from the host) | `POSTGRES_HOST_PORT`, default 5433 |
| Redis | 127.0.0.1:6379 (from the host) | `REDIS_HOST_PORT`, default 6379 |

From the host use `127.0.0.1`, not `localhost` (on Windows `localhost` may resolve to IPv6). Inside the compose
network the services are `postgres:5432` and `redis:6379` regardless of the host ports. To open the dev stack to
another device, use a local, untracked `docker-compose.override.yml`.
Backend health: `http://127.0.0.1:3001/api/v1/status`.

---

## Quick Commands

```bash
# Start all services
docker compose up -d

# Follow logs
docker compose logs -f

# Shell into backend
docker compose exec backend sh

# Shell into frontend  
docker compose exec frontend sh

# Connect to postgres
docker compose exec postgres psql -U admin -d monorepo_db

# Connect to redis (it requires a password; REDISCLI_AUTH keeps it off the command line. Without it: NOAUTH)
docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli'

# Conferir a política do Redis (filas BullMQ): esperado noeviction e appendonly yes
docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli config get maxmemory-policy'
docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli config get appendonly'

# Generate Prisma client
docker compose exec backend yarn prisma:generate

# Apply existing migrations (no reset)
docker compose exec backend sh -c "cd packages/backend && npx prisma migrate deploy"

# Run tests
docker compose exec backend yarn test
docker compose exec frontend yarn test

# Stop all services
docker compose down
```

---

## Service Details

### Backend (NestJS)
- Port: 3001 (127.0.0.1 only)
- Debugger: 9229 (127.0.0.1 only)
- Hot reload: Enabled (bind mount)
- Database: PostgreSQL (postgres:5432)
- Cache: Redis (redis:6379)

### Frontend (Next.js)
- Port: 3000
- Hot reload: Enabled (bind mount)
- API: http://localhost:3001

### PostgreSQL
- Host port: `POSTGRES_HOST_PORT`, default 5433 on 127.0.0.1 (5432 is often taken by a native Postgres on Windows); internal 5432
- User: admin
- Password: `DB_PASSWORD` from the root `.env` (required, no default; `./scripts/dev.sh env` generates it)
- Database: monorepo_db
- An existing `postgres_data` volume keeps its old password: see "Existing Postgres volume" below

### Redis
- Host port: `REDIS_HOST_PORT`, default 6379 on 127.0.0.1 (use e.g. 6380 when a local Redis already listens on 6379); internal 6379
- Password required (`--requirepass`): `REDIS_PASSWORD` from the root `.env`, also embedded in the backend's `REDIS_URL`

---

## Environment Variables

The docker-compose.yml automatically sets (the passwords come from the root `.env`, required, no defaults):
- `DATABASE_URL=postgresql://admin:${DB_PASSWORD}@postgres:5432/monorepo_db`
- `REDIS_URL=redis://:${REDIS_PASSWORD}@redis:6379`
- `NEXT_PUBLIC_API_URL=http://localhost:3001`

The backend reads everything else from `packages/backend/.env.docker` (`env_file`, copy it from
`.env.docker.example`). `packages/backend/.env` is for running the backend on the host and uses `127.0.0.1`; see
`docs/DEVELOPMENT.md`. The backend's old `.env.local` is no longer used: rename it to `.env.docker`.

---

## Debugging

### Node.js Debugger
Port 9229 is published on `127.0.0.1` only (a debugger runs code, never open it to the network). Add to
`.vscode/launch.json`:

```json
{
  "type": "node",
  "request": "attach",
  "name": "Attach to Docker Backend",
  "port": 9229
}
```

Then press F5 in VS Code to debug.

### Prisma Studio
```bash
docker compose exec backend yarn db:studio
# Opens at http://localhost:5555
```

### View Logs
```bash
docker compose logs -f backend      # Backend only
docker compose logs -f frontend     # Frontend only
docker compose logs -f postgres     # Database only
```

---

## Troubleshooting

### Port already in use
Postgres and Redis host ports come from env vars, no file edit needed:
```bash
REDIS_HOST_PORT=6380 POSTGRES_HOST_PORT=5434 docker compose up -d
```
For the app ports, edit docker-compose.yml and change the host port (the number after `127.0.0.1:`):
```yaml
ports:
  - '127.0.0.1:3000:3000'  # Change 3000 if already taken (keep the 127.0.0.1: prefix)
  - '127.0.0.1:3001:3001'  # Change 3001 if already taken
```

### Existing Postgres volume (password does not change)
Postgres only applies `POSTGRES_PASSWORD` when it initializes an **empty** volume. If you already have `postgres_data`
(created with the old password), changing `DB_PASSWORD` does not change the stored password and the backend can no
longer connect (`password authentication failed`). In order of preference:

1. Change the password inside the database (your data stays):
   ```bash
   docker compose up -d postgres
   NEW=$(sed -n 's/^DB_PASSWORD=//p' .env | tail -n 1)
   printf "ALTER USER admin PASSWORD '%s';\n" "$NEW" | docker compose exec -T postgres psql -U admin -d monorepo_db
   ```
2. Put the old value in the root `.env` (`DB_PASSWORD=...`) **before** running `./scripts/dev.sh env`, which only fills in
   what is missing. This keeps the old password; acceptable only because Postgres is now bound to loopback.
3. Recreate the volume: **dev data is lost**. Never `docker compose down -v` without the owner's decision.

### Services won't start
```bash
# Rebuild without cache
docker compose build --no-cache
docker compose up -d

# Check health
docker compose ps
```

### Reset everything
```bash
# Remove all containers and volumes (DESTRUCTIVE)
docker compose down -v

# Start fresh
docker compose up -d
```

---

## Docker Patterns Applied

✅ Multi-stage Dockerfile (dev target)
✅ Health checks on all services (Postgres checks the configured database; backend calls `/api/v1/status`)
✅ Bind mounts for hot reload + anonymous volumes for deps
✅ Service discovery via network names
✅ Environment-specific overrides
✅ .dockerignore to exclude unnecessary files

---

## See Also

- `docker-compose.yml` - Main configuration
- `Makefile.docker` - Convenient make commands
- `packages/backend/Dockerfile` - Backend image
- `packages/frontend/Dockerfile` - Frontend image

## Redis: política de memória e persistência

O mesmo Redis guarda as filas BullMQ (`sales-post-dispatch`, `campaign-runs`) e as chaves do throttler. A política
fica escrita no `command:` do compose, não herdada de um padrão da imagem:

- `--maxmemory-policy noeviction`: com a memória cheia o Redis recusa novas escritas (erro visível) em vez de
  descartar chaves. Com `allkeys-lru` ele poderia evictar jobs de retry antes de rodarem.
- `--appendonly yes`: o AOF faz os jobs pendentes sobreviverem a reinício do container (o snapshot RDB padrão
  perderia minutos de jobs).
- `--maxmemory`: dev 256mb; staging 192mb (container de 256M). Em produção use cerca de 75% do limite do container
  (ex.: 384mb para 512M) para o Redis recusar escrita antes de o kernel matar o processo.

Senha: o Redis inicia com `--requirepass` e a senha vem de `REDIS_PASSWORD` (obrigatória, no `.env` da raiz); o backend
a recebe dentro da `REDIS_URL`. Sem senha, qualquer comando responde `NOAUTH`.

Verificação: `docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli config get maxmemory-policy'`
(`noeviction`) e `config get appendonly` (`yes`). Fora de escopo: separar o Redis de fila do de throttler.
