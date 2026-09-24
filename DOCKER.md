# Docker Setup for Projeto Feedback Pro

Complete Docker and Docker Compose configuration for local development with NX monorepo.

## Quick Start

### Prerequisites
- Docker Desktop installed (Windows, macOS, or Linux)
- At least 4GB RAM allocated to Docker
- Ports 3000, 3001, 5433, 6379 available

### Start Everything

```bash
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
| PostgreSQL | localhost:5433 | 5433 |
| Redis | localhost:6379 | 6379 |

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

# Connect to redis
docker compose exec redis redis-cli

# Generate Prisma client
docker compose exec backend yarn prisma:generate

# Run migrations
docker compose exec backend yarn db:migrate

# Run tests
docker compose exec backend yarn test
docker compose exec frontend yarn test

# Stop all services
docker compose down
```

---

## Service Details

### Backend (NestJS)
- Port: 3001
- Debugger: 9229
- Hot reload: Enabled (bind mount)
- Database: PostgreSQL (postgres:5433)
- Cache: Redis (redis:6379)

### Frontend (Next.js)
- Port: 3000
- Hot reload: Enabled (bind mount)
- API: http://localhost:3001

### PostgreSQL
- Port: 5433 (to avoid conflict with native Postgres)
- User: admin
- Password: secret
- Database: monorepo_db

### Redis
- Port: 6379
- No authentication

---

## Environment Variables

The docker-compose.yml automatically sets:
- `DATABASE_URL=postgresql://admin:secret@postgres:5433/monorepo_db`
- `REDIS_URL=redis://redis:6379`
- `NEXT_PUBLIC_API_URL=http://localhost:3001`

For additional env vars, create `.env.local` in packages/backend/.

---

## Debugging

### Node.js Debugger
Port 9229 is exposed. Add to `.vscode/launch.json`:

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
Edit docker-compose.yml and change the host port (first number):
```yaml
ports:
  - '3000:3000'  # Change 3000 if already taken
  - '3001:3001'  # Change 3001 if already taken
```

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
✅ Health checks on all services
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
