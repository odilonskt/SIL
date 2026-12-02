# 🎉 Deploy Produção - Resumo de Implementação

Você agora tem um ambiente **completo** para rodar frontend e backend **simultaneamente em produção**.

## 📦 O que foi criado?

### 1. 🚀 Scripts de Produção

| Arquivo              | Função                                                        |
| -------------------- | ------------------------------------------------------------- |
| [scripts/prod.sh](../scripts/prod.sh)   | Script principal para produção (build, start, docker, deploy) |
| [Makefile](../Makefile) | Comandos simplificados para tudo (make deploy, make test)     |

### 2. 🐳 Docker

| Arquivo                                                      | Função                                                 |
| ------------------------------------------------------------ | ------------------------------------------------------ |
| [docker-compose.prod.yml](../docker-compose.prod.yml)           | Docker Compose otimizado para produção                 |
| [nginx.conf](../nginx.conf)                                     | Configuração Nginx (reverse proxy, SSL, rate limiting) |
| [packages/backend/Dockerfile](../packages/backend/Dockerfile)   | Multi-stage build otimizado                            |
| [packages/frontend/Dockerfile](../packages/frontend/Dockerfile) | Multi-stage build otimizado                            |

### 3. 📝 Configuração

| Arquivo                                            | Função                            |
| -------------------------------------------------- | --------------------------------- |
| [.env.production.example](../.env.production.example) | Template de variáveis de produção |
| [package.json](../package.json)                       | Scripts Yarn atualizados          |

### 4. 📚 Documentação

| Arquivo                                | Função                                 |
| -------------------------------------- | -------------------------------------- |
| [DEPLOY.md](DEPLOY.md)                 | Guia completo e detalhado de deploy    |
| [DEVELOPMENT.md](DEVELOPMENT.md)       | Comandos de desenvolvimento            |
| [DOCKER.md](DOCKER.md)                 | Troubleshooting e boas práticas Docker |

## 🎯 Como Usar?

### ✨ Opção 1: Um Comando (RECOMENDADO)

```bash
make deploy
```

**O que acontece:**

1. ✅ Build otimizado do backend (NestJS)
2. ✅ Build otimizado do frontend (Next.js)
3. ✅ Docker containers iniciam automaticamente
4. ✅ Frontend disponível em http://localhost:3000
5. ✅ Backend disponível em http://localhost:3001
6. ✅ Database PostgreSQL rodando (senha obrigatória, sem porta publicada no host)
7. ✅ Redis rodando (cache/rate limit + filas BullMQ, com senha e sem porta publicada no host)

### 🔧 Opção 2: Passo a Passo

```bash
# Preparar
cp .env.production.example .env.production
nano .env.production  # Editar valores reais; POSTGRES_PASSWORD e REDIS_PASSWORD são obrigatórias (openssl rand -hex 24)
export COMPOSE_ENV_FILES=.env.production  # o Compose só lê `.env` sozinho; vale para `make` e `scripts/prod.sh` (DEPLOY.md)

# Build
make build:prod

# Deploy
make docker:up

# Verificar
make health
```

### 📝 Opção 3: Com Script Detalhado

```bash
./scripts/prod.sh help              # Ver todos os comandos
./scripts/prod.sh build             # Build
./scripts/prod.sh docker:up         # Docker up
./scripts/prod.sh status            # Status
./scripts/prod.sh health            # Health check
./scripts/prod.sh docker:logs       # Ver logs
```

## 📊 Fluxo de Produção

```
┌─────────────────────────────────────────────────────┐
│                   make deploy                        │
└──────────────────┬──────────────────────────────────┘
                   │
        ┌──────────┴──────────┐
        ▼                     ▼
   ┌─────────┐          ┌──────────┐
   │ Build   │          │ Build    │
   │ Backend │          │ Frontend │
   │ NestJS  │          │ Next.js  │
   └────┬────┘          └────┬─────┘
        │                    │
        └─────────┬──────────┘
                  ▼
        ┌─────────────────────┐
        │  Docker Compose     │
        │  up -d              │
        └──────────┬──────────┘
                   │
        ┌──────────┼──────────┐
        ▼          ▼          ▼
     ┌─────┐  ┌────────┐  ┌──────────┐
     │ DB  │  │Backend │  │ Frontend │
     │ :54 │  │ :3001  │  │ :3000    │
     └─────┘  └────────┘  └──────────┘
        │           │          │
        └───────────┴──────────┘
              Produção
```

## 🚀 Comandos Disponíveis

### Build & Deploy

```bash
make build              # Build apenas
make deploy             # Build + Docker up
make full-deploy        # Tudo do zero (rebuild images)
```

### Docker Management

```bash
make docker:up          # Iniciar containers
make docker:down        # Parar containers
make docker:logs        # Ver logs
make docker:status      # Ver status
make docker:rebuild     # Rebuild images
```

### Monitoramento

```bash
make health             # Health check
make status             # Status dos containers
make docker:logs        # Logs em tempo real
```

### Manutenção

```bash
make clean              # Limpar builds
make test               # Rodar testes
make lint               # Rodar linter
make type-check         # Type checking
```

### Database

```bash
make db:migrate         # Migrations
make db:studio          # Prisma Studio
make db:push            # Push schema
```

## 🔐 Configuração de Produção

### Variáveis Obrigatórias

```env
# .env.production (NÃO COMMITAR!)

# Database
DATABASE_URL="postgresql://user:<DEFINA_POSTGRES_PASSWORD>@host:5432/db"
# Obrigatórias, sem valor padrão (openssl rand -hex 24: hex, porque a senha entra em URLs)
POSTGRES_PASSWORD="<DEFINA_POSTGRES_PASSWORD>"
REDIS_PASSWORD="<DEFINA_REDIS_PASSWORD>"

# Security
JWT_SECRET="gVkYp2s5v8x!@#$%^&*()_+-=[]{}000000000000"

# URLs
FRONTEND_URL="https://app.example.com"
API_BASE_URL="https://api.example.com"
CORS_ORIGINS="https://app.example.com"
CREDENTIAL_ENCRYPTION_KEY="<openssl rand -hex 32>"
NEXT_PUBLIC_API_URL="https://api.example.com/api"

# Mode
NODE_ENV=production
NEXT_PUBLIC_ENV=production
```

### Gerar Secrets

```bash
# JWT Secret (32+ caracteres)
openssl rand -base64 32
```

## 📈 Arquitetura em Produção

```
┌─────────────────────────────────────────────┐
│          Cliente (Browser)                   │
│    http://localhost:3000 (or HTTPS)         │
└──────────────────┬──────────────────────────┘
                   │
        ┌──────────┴──────────┐
        ▼                     ▼
   ┌─────────────┐      ┌────────────┐
   │  Frontend   │      │   Nginx    │
   │ Next.js     │      │  (optional)│
   │ :3000       │      │  Proxy     │
   └──────┬──────┘      └─────┬──────┘
          │                   │
          └────────┬──────────┘
                   │
              ┌────▼────┐
              │ Backend  │
              │ NestJS   │
              │ :3001    │
              └──┬────┬──┘
                 │    │
         ┌───────▼┐ ┌─▼────────┐
         │Database│ │  Redis   │
         │Postgres│ │ (cache + │
         │ :5432  │ │ BullMQ)  │
         └────────┘ └──────────┘
```

O `docker-compose.prod.yml` também sobe um serviço `redis` (`redis:7-alpine`, com persistência AOF e senha obrigatória:
`REDIS_PASSWORD`, entregue ao backend dentro da `REDIS_URL`). Ele não publica porta no host: só é acessível dentro da
rede `feedback-network` do Compose, em `redis:6379`. O Postgres também não publica porta (acesso por `exec postgres`,
veja [DEPLOY.md](DEPLOY.md)). O backend usa o Redis no rate limit (`ThrottlerStorageRedisService`) e nas filas BullMQ
(`campaigns`, `automation`); sem ele, `GET /api/v1/status` responde 503 com `services.redis: "down"`.

### Migrations, uploads e backup

- O `docker-compose.prod.yml` tem um serviço `migrate` (`prisma migrate deploy`, roda uma vez e sai). O `backend` só
  inicia depois dele terminar com sucesso; se a migração falhar, `up -d` (e `scripts/prod.sh docker:up`) saem com erro.
- Avatares enviados ficam no volume nomeado `backend_uploads` (`/app/packages/backend/uploads`) e sobrevivem a
  recriações do container. O banco fica em `postgres_data`.
- Backup/restore do Postgres: `make backup ARQUIVO=...` / `make restore ARQUIVO=... CONFIRM_RESTORE=yes`
  (`scripts/db-backup.sh`); teste primeiro num banco descartável, veja [DEPLOY.md](DEPLOY.md).
- Postgres 15 em dev, staging, CI e produção.
- Banco que já está em uso: trocar `POSTGRES_PASSWORD` no `.env.production` **não** muda a senha do volume existente.
  É preciso `ALTER USER` antes de reiniciar o stack (ação HUMANA; procedimento em [DEPLOY.md](DEPLOY.md)). Nunca
  `down -v` para contornar isso.

## ✅ Checklist Pré-Deploy

- [ ] Clonar repositório
- [ ] Criar `.env.production` a partir do `.env.production.example`
- [ ] Editar variáveis com valores reais (`POSTGRES_PASSWORD` e `REDIS_PASSWORD` fortes, `openssl rand -hex 24`;
      `grep -v '^#' .env.production | grep DEFINA_` e `grep -E '^(POSTGRES|REDIS)_PASSWORD=("")?$' .env.production`
      precisam sair vazios)
- [ ] `export COMPOSE_ENV_FILES=.env.production` (o Compose só lê `.env` sozinho)
- [ ] Rodar `make deploy`
- [ ] Verificar logs `make docker:logs`
- [ ] Health check `make health`
- [ ] Frontend em http://localhost:3000 ✓
- [ ] Backend em http://localhost:3001/api/v1/status ✓

## 🎯 Próximas Etapas

- [ ] Configurar SSL/HTTPS com Nginx
- [ ] Setup monitoramento (New Relic, Datadog)
- [ ] Configurar backups automáticos
- [ ] Setup alertas para falhas
- [ ] Configurar CI/CD completo (GitHub Actions)
- [ ] Documentação de runbooks

## 🔗 Documentação Relacionada

- **[DEPLOY.md](DEPLOY.md)** - Guia completo e detalhado
- **[DOCKER.md](DOCKER.md)** - Docker Compose e troubleshooting
- **[DEVELOPMENT.md](DEVELOPMENT.md)** - Desenvolvimento e comandos
- **[README.md](README.md)** - Índice central
- **[SECURITY.md](../SECURITY.md)** - Segurança em produção
- **[PERFORMANCE.md](PERFORMANCE.md)** - Otimizações

## 💡 Resumo

Agora você tem:

✅ **1 comando para deploy**: `make deploy`
✅ **Docker Compose otimizado**: Para produção
✅ **Nginx configurado**: Reverse proxy e load balancing
✅ **Múltiplas opções**: Script, Makefile, Docker
✅ **Documentação completa**: Deploy, Docker, Security
✅ **Ambiente facilitado**: Tudo automático e simples

## 🚀 Start Now!

```bash
# 1. Preparação
cp .env.production.example .env.production

# 2. Editar arquivo com valores reais (inclui POSTGRES_PASSWORD e REDIS_PASSWORD, obrigatórias)
nano .env.production
export COMPOSE_ENV_FILES=.env.production

# 3. Deploy em um comando!
make deploy

# 4. Verificar
make health

# 5. Acessar
# Frontend: http://localhost:3000
# Backend: http://localhost:3001/api/v1/status
```

**Pronto! Frontend e Backend rodando simultâneos em produção! 🎉**
