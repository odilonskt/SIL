# Docker Verification Checklist

Step-by-step verification that all services are running correctly after `docker compose up -d`.

---

## 1️⃣ Check Container Health

```bash
docker compose ps
```

**Expected output:**
```
NAME                 COMMAND                 SERVICE       STATUS            PORTS
projeto_postgres     "docker-entrypoint..."  postgres      Up (healthy)      0.0.0.0:5433->5432/tcp
projeto_redis        "redis-server"          redis         Up (healthy)      0.0.0.0:6379->6379/tcp
projeto_backend      "docker-entrypoint..."  backend       Up (healthy)      0.0.0.0:3001->3001/tcp, 0.0.0.0:9229->9229/tcp
projeto_frontend     "docker-entrypoint..."  frontend      Up (healthy)      0.0.0.0:3000->3000/tcp
```

All services should show `Up (healthy)`. If not, check logs:
```bash
docker compose logs <service-name>
```

---

## 2️⃣ Verify Database Connection

```bash
# Connect to PostgreSQL
docker compose exec postgres psql -U admin -d monorepo_db -c "\dt"

# Expected: List of tables (users, products, campaigns, etc.)
```

**Output:**
```
               List of relations
 Schema |           Name            | Type  | Owner
--------+---------------------------+-------+-------
 public | _prisma_migrations        | table | admin
 public | user                      | table | admin
 public | product                   | table | admin
 public | affiliate_link            | table | admin
 ...
```

---

## 3️⃣ Verify Redis Connection

```bash
# Connect to Redis
docker compose exec redis redis-cli ping

# Expected: PONG
```

Also check memory and info:
```bash
docker compose exec redis redis-cli info memory
docker compose exec redis redis-cli dbsize
```

---

## 4️⃣ Test Backend API

```bash
# Health check
curl http://localhost:3001/health

# Expected: 
# {"status":"ok"}
```

Check API documentation:
```bash
curl http://localhost:3001/api
```

Should return OpenAPI/Swagger documentation.

---

## 5️⃣ Test Frontend

Open in browser:
```
http://localhost:3000
```

**Expected:**
- Page loads without errors
- Navigation menu visible
- No console errors (F12 → Console tab)

---

## 6️⃣ Verify Database Migrations

```bash
# List completed migrations
docker compose exec backend yarn prisma migrate status

# Expected: All migrations marked as "✔ applied"
```

Check if seed data was created:
```bash
docker compose exec postgres psql -U admin -d monorepo_db -c "SELECT COUNT(*) FROM \"user\";"

# Expected: Some rows if seeded
```

---

## 7️⃣ Verify Environment Variables

```bash
# Check backend env
docker compose exec backend env | grep -i "database\|redis\|jwt"

# Expected: DATABASE_URL, REDIS_URL, JWT_SECRET all set
```

---

## 8️⃣ Check Hot Reload (Development)

**Backend:**
1. Edit `packages/backend/src/app.module.ts` (add a comment)
2. Save the file
3. Check backend logs: `docker compose logs -f backend`
4. Should see NestJS recompiling

**Frontend:**
1. Edit `packages/frontend/src/app/page.tsx` (change text)
2. Save the file
3. Frontend should refresh automatically at `http://localhost:3000`

---

## 9️⃣ Run Tests

```bash
# Backend tests
docker compose exec backend yarn test

# Frontend tests
docker compose exec frontend yarn test
```

Both should pass (or show test results).

---

## 🔟 Verify Rate Limiting

Create multiple requests to same endpoint:
```bash
for i in {1..150}; do curl -s http://localhost:3001/health > /dev/null && echo "Request $i"; done
```

After ~120 requests, should see `429 Too Many Requests` (rate limit).

---

## Troubleshooting

### Service not healthy

```bash
# Check specific service logs
docker compose logs postgres
docker compose logs redis
docker compose logs backend
docker compose logs frontend

# Watch logs in real-time
docker compose logs -f backend
```

### Port conflict

If port is already in use:
1. Edit `docker-compose.yml`
2. Change the first port number: `'3001:3001'` → `'3002:3001'`
3. Restart: `docker compose restart`

### Database connection timeout

```bash
# Check postgres is actually running
docker compose exec postgres pg_isready -U admin

# Should output: accepting connections

# Reset database if corrupted
docker compose down -v
docker compose up postgres  # Wait for it to be healthy
```

### Out of memory

```bash
# Check Docker resource usage
docker stats

# Reduce allocated RAM or increase Docker limits
# Docker Desktop → Preferences → Resources
```

### Redis connection refused

```bash
# Check Redis is running and accepting connections
docker compose exec redis redis-cli ping

# Should output: PONG
```

---

## Quick Diagnostic Script

Run this to verify everything at once:

```bash
#!/bin/bash
set -e

echo "🔍 Docker Verification Checklist"
echo ""

echo "1️⃣  Checking containers..."
docker compose ps || { echo "❌ Docker Compose not working"; exit 1; }

echo ""
echo "2️⃣  Testing database..."
docker compose exec postgres psql -U admin -d monorepo_db -c "SELECT 1" || { echo "❌ Database not responding"; exit 1; }
echo "✅ Database OK"

echo ""
echo "3️⃣  Testing Redis..."
docker compose exec redis redis-cli ping || { echo "❌ Redis not responding"; exit 1; }
echo "✅ Redis OK"

echo ""
echo "4️⃣  Testing backend..."
curl -s http://localhost:3001/health > /dev/null || { echo "❌ Backend not responding"; exit 1; }
echo "✅ Backend OK"

echo ""
echo "5️⃣  Testing frontend..."
curl -s http://localhost:3000 > /dev/null || { echo "❌ Frontend not responding"; exit 1; }
echo "✅ Frontend OK"

echo ""
echo "✨ All checks passed!"
```

Save as `verify_docker.sh` and run:
```bash
chmod +x verify_docker.sh
./verify_docker.sh
```

---

## Next Steps

After verification:

1. ✅ Start developing
2. ✅ Read `GETTING_STARTED.md` for development workflow
3. ✅ Read `DOCKER.md` for container management
4. ✅ Read `REDIS_MODELING.md` for caching patterns

---

## Common Errors & Fixes

| Error | Cause | Fix |
|-------|-------|-----|
| `postgres is unhealthy` | Database initialization failed | `docker compose logs postgres` |
| `Cannot connect to database` | DATABASE_URL wrong | Check `.env.local` |
| `redis.com refused connection` | Redis not running | `docker compose up redis -d` |
| `Frontend blank page` | API not accessible | Check `NEXT_PUBLIC_API_URL` |
| `429 Too Many Requests` | Rate limiter blocking | Normal after many requests |
| `Port 3001 already in use` | Another service on port | Change port in `docker-compose.yml` |

---

Happy verifying! 🎉
