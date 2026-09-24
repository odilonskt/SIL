# Getting Started with Projeto Feedback Pro

A complete affiliate marketing automation SaaS built with NestJS, Next.js, PostgreSQL, and Redis.

---

## Prerequisites

- **Docker Desktop** (Windows/Mac/Linux) — [Download](https://www.docker.com/products/docker-desktop)
- **Git** — [Download](https://git-scm.com/)
- **Node.js 18+** (optional, for local development without Docker)
- **4GB+ RAM** allocated to Docker

---

## Quick Start (5 minutes)

### 1. Clone & Install

```bash
git clone <repo-url>
cd projeto-feedback-prod
yarn install
```

### 2. Set Up Environment

Copy the Docker environment template:

```bash
cp packages/backend/.env.docker.example packages/backend/.env.local
```

**Important keys to update in `.env.local`:**
- `JWT_SECRET` - Replace with a secure random string (min 32 chars)
- `JWT_REFRESH_SECRET` - Replace with another secure random string
- `CREDENTIAL_ENCRYPTION_KEY` - Generate with: `openssl rand -hex 32`

### 3. Start All Services

```bash
docker compose up -d
```

This starts:
- **PostgreSQL** on `localhost:5433`
- **Redis** on `localhost:6379`
- **Backend API** on `http://localhost:3001`
- **Frontend** on `http://localhost:3000`

### 4. Initialize Database

```bash
docker compose exec backend yarn prisma:generate
docker compose exec backend yarn db:migrate
docker compose exec backend yarn db:seed
```

### 5. Access the App

- **Frontend** → http://localhost:3000
- **Backend API** → http://localhost:3001
- **API Docs** → http://localhost:3001/api

---

## Useful Commands

### View Logs

```bash
docker compose logs -f                  # All services
docker compose logs -f backend          # Backend only
docker compose logs -f frontend         # Frontend only
docker compose logs -f postgres         # Database only
```

### Shell Access

```bash
docker compose exec backend sh           # Backend shell
docker compose exec frontend sh          # Frontend shell
docker compose exec postgres psql -U admin -d monorepo_db  # Database console
docker compose exec redis redis-cli      # Redis console
```

### Development

```bash
# Generate Prisma client (after schema changes)
docker compose exec backend yarn prisma:generate

# Run migrations
docker compose exec backend yarn db:migrate

# Run tests
docker compose exec backend yarn test
docker compose exec frontend yarn test

# Lint & format
docker compose exec backend yarn lint:fix
docker compose exec frontend yarn lint:fix

# Type check
docker compose exec backend yarn type-check
docker compose exec frontend yarn type-check
```

### Debugging

**Node.js Debugger** on port 9229:
1. Add to `.vscode/launch.json`:
```json
{
  "type": "node",
  "request": "attach",
  "name": "Attach to Docker Backend",
  "port": 9229
}
```
2. Press `F5` in VS Code

**Prisma Studio** (visual database editor):
```bash
docker compose exec backend yarn db:studio
# Opens at http://localhost:5555
```

### Stop Services

```bash
docker compose down                    # Stop all
docker compose down -v                 # Stop + remove volumes (DESTRUCTIVE)
```

---

## Project Structure

```
projeto-feedback-prod/
├── packages/
│   ├── backend/                    # NestJS API
│   │   ├── src/
│   │   │   ├── modules/           # 15+ feature modules
│   │   │   │   ├── auth/          # JWT, OAuth, 2FA
│   │   │   │   ├── products/      # Product management
│   │   │   │   ├── marketplace/   # 40+ marketplace integrations
│   │   │   │   ├── affiliate-links/
│   │   │   │   ├── campaigns/
│   │   │   │   ├── automation/    # BullMQ queue, publishers
│   │   │   │   ├── analytics/     # Click tracking, metrics
│   │   │   │   ├── api-keys/      # User API keys
│   │   │   │   └── ...
│   │   │   ├── config/            # Env validation (Zod)
│   │   │   ├── shared/            # Prisma, crypto, mail
│   │   │   └── app.module.ts      # Root module
│   │   ├── prisma/
│   │   │   ├── schema.prisma      # Database schema
│   │   │   ├── migrations/        # Schema history
│   │   │   └── seed.ts            # Sample data
│   │   ├── test/                  # E2E tests
│   │   ├── Dockerfile             # Multi-stage (dev/prod)
│   │   └── .env.example            # Env template
│   │
│   └── frontend/                   # Next.js App Router
│       ├── src/
│       │   ├── app/               # Routes (App Router)
│       │   │   ├── dashboard/
│       │   │   ├── products/
│       │   │   ├── automations/
│       │   │   ├── campaigns/
│       │   │   ├── affiliate-links/
│       │   │   └── ...
│       │   ├── components/        # React components
│       │   │   ├── ui/            # shadcn-style primitives
│       │   │   ├── dashboard/
│       │   │   ├── automations/
│       │   │   └── ...
│       │   ├── lib/               # Utilities (api.ts, etc)
│       │   ├── hooks/             # React hooks
│       │   └── styles/            # Tailwind tokens
│       ├── Dockerfile             # Multi-stage (dev/prod)
│       └── next.config.js
│
├── docker-compose.yml             # Services: postgres, redis, backend, frontend
├── docker-compose.prod.yml        # Production overrides (optional)
├── Makefile.docker                # Make commands for containers
├── DOCKER.md                      # Docker guide
├── REDIS_MODELING.md              # Redis best practices
├── CLAUDE.md                      # Project guidelines
├── ENVIRONMENT_VARIABLES.md       # Complete env reference
└── README.md                      # Project overview
```

---

## Key Features

### ✨ Affiliate Link Generation
- 40+ marketplaces: Amazon, Mercado Livre, Shopee, AliExpress, eBay, Etsy, Awin network, etc.
- Official APIs only — no scraping, no detection evasion
- Link tracking with click logs and analytics

### 🤖 Automation & Campaigns
- Campaign builder: products → channels → schedule → templates → launch
- 14+ channels: Telegram, Discord, WhatsApp, X, Instagram, TikTok Shop, Notion, etc.
- BullMQ queue for reliable job processing
- Job retry with exponential backoff

### 📊 Real-Time Analytics
- Click tracking by product, marketplace, channel
- Campaign performance metrics
- Daily/hourly statistics with LGPD 90-day retention

### 🔐 Security
- JWT + OAuth (Google, Microsoft, Facebook)
- TOTP 2FA
- Rate limiting (120/min by IP, 60/min by API key)
- IP-based login security with anomaly detection
- API key management with request logging

### 🌍 Internationalization
- Portuguese (Brazil) default
- Responsive design (mobile, tablet, desktop)
- Dark mode support

---

## Development Workflow

### Making a Change

1. **Create a branch** off `main`:
   ```bash
   git checkout -b feature/my-feature
   ```

2. **Make your changes**:
   - Backend: `packages/backend/src/modules/...`
   - Frontend: `packages/frontend/src/...`

3. **Run tests**:
   ```bash
   docker compose exec backend yarn test
   docker compose exec frontend yarn test
   ```

4. **Type check & lint**:
   ```bash
   docker compose exec backend yarn type-check yarn lint:fix
   docker compose exec frontend yarn type-check yarn lint:fix
   ```

5. **Commit** with descriptive message:
   ```bash
   git commit -m "feat: add new feature description"
   ```

6. **Push & create a PR**:
   ```bash
   git push origin feature/my-feature
   ```

---

## Database

### Prisma Schema
Located in `packages/backend/prisma/schema.prisma` (~640 lines).

Key models:
- `User` - Auth, roles (USER/ADMIN)
- `Product` - Imported from marketplaces
- `AffiliateLink` - Generated links
- `AffiliateLinkClick` - Click logs
- `Campaign` - Product campaigns
- `CampaignProduct` - Campaign-product association
- `Automation` - Scheduled tasks
- `SalesPost` - Publication history
- `ApiKey` - User API keys
- `AuditLog` - Security audit trail
- `RequestLog` - IP request logging
- `LoginAttempt` - Login tracking
- `UserIpSession` - IP session tracking

### Running Migrations

```bash
# Create and run a new migration
docker compose exec backend yarn db:migrate

# View migrations
docker compose exec backend yarn prisma migrate list

# Reset database (⚠️ DESTRUCTIVE)
docker compose exec backend yarn prisma migrate reset
```

---

## Redis

Redis is used for:
1. **Rate limiting** - Shared across instances via ThrottlerStorageRedisService
2. **Job queue** - BullMQ for async automation publishing
3. **Caching** (future) - Session data, analytics buckets

See `REDIS_MODELING.md` for detailed key naming and data structure conventions.

---

## Troubleshooting

### Services won't start
```bash
# Check container logs
docker compose logs -f backend
docker compose logs -f postgres

# Rebuild without cache
docker compose build --no-cache
docker compose up -d
```

### Port already in use
Edit `docker-compose.yml` and change the host port (first number):
```yaml
ports:
  - '3000:3000'  # Change 3000 if already taken
  - '3001:3001'  # Change 3001 if already taken
```

### Database connection refused
```bash
# Check postgres health
docker compose ps postgres

# View postgres logs
docker compose logs postgres

# Wait for postgres to be ready
docker compose up postgres
# Then in another terminal
docker compose exec postgres psql -U admin -c "SELECT 1"
```

### Out of memory / disk space
```bash
# Clean up Docker
docker system prune -a
docker volume prune

# Restart services
docker compose down -v
docker compose up -d
```

---

## Security Notes

⚠️ **Never commit secrets:**
- `.env` files with real passwords
- API keys, tokens, credentials
- Private signing keys

✅ **Use `.env.local`** (in `.gitignore`) for local secrets

✅ **Use environment secrets** in CI/CD pipelines (GitHub Actions, etc.)

✅ **Rotate secrets regularly** in production

---

## Performance Tips

### Local Development
- Run `yarn dev` (direct Node) instead of Docker for faster feedback
- Use `yarn dev:backend` and `yarn dev:frontend` in separate terminals
- Enable Node debugger on port 9229

### Database
- Index frequently queried fields: `userId`, `productId`, `createdAt`, `status`
- Use `select` in Prisma queries to fetch only needed fields
- Monitor slow queries in production

### Redis
- Monitor memory usage and set `maxmemory-policy`
- Use TTL for all temporary data (sessions, counters)
- Pipeline commands when possible

---

## Deployment

See `DOCKER.md`, `DEPLOY.md`, and the Makefile for production deployment patterns.

---

## Next Steps

1. ✅ **Start Docker**: `docker compose up -d`
2. ✅ **Initialize DB**: `docker compose exec backend yarn db:migrate`
3. ✅ **Access frontend**: http://localhost:3000
4. 📖 **Read DOCKER.md** for detailed container management
5. 📖 **Read REDIS_MODELING.md** for data structure best practices
6. 🧪 **Run tests**: `docker compose exec backend yarn test`
7. 📚 **Explore API**: http://localhost:3001/api (Swagger docs)

---

## Support

- **Questions**: Check CLAUDE.md for project guidelines
- **Issues**: See SECURITY_ISSUES.md for known vulnerabilities
- **CLI Help**: Type `/help` in Claude Code
- **Feedback**: Use the feedback command in Claude Code

Happy coding! 🚀
