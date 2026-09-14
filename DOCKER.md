# 🐳 Docker & Docker Compose

Guia completo para usar Docker no projeto `projeto-feedback-prod`.

## 📋 Índice

1. [Visão Geral](#visão-geral)
2. [Pré-requisitos](#pré-requisitos)
3. [Docker Compose](#docker-compose)
4. [Comandos Básicos](#comandos-básicos)
5. [Troubleshooting](#troubleshooting)
6. [Boas Práticas](#boas-práticas)

## 🎯 Visão Geral

O projeto usa Docker Compose para orquestrar:

- **Backend (NestJS)**: API REST na porta `3001`
- **Frontend (Next.js)**: Aplicação web na porta `3000`
- **PostgreSQL**: Banco de dados na porta `5432`
- **Redis**: Fila de automações (BullMQ) e rate limiting na porta `6379`

### Arquitetura

```
┌─────────────────────────────────────┐
│      Docker Compose Network         │
├─────────────────────────────────────┤
│                                     │
│  ┌──────────┐  ┌──────────┐  ┌───┐ │
│  │ Frontend │  │ Backend  │  │DB│ │
│  │ :3000   │  │ :3001   │  │  │ │
│  └─────┬────┘  └────┬────┘  └──┬─┘ │
│        │            │          │   │
│        └────────────┴──────────┘   │
│            Comunicação interna    │
│                                     │
└─────────────────────────────────────┘
         Host (seu computador)
```

## ✅ Pré-requisitos

### Instalação

**macOS (Homebrew):**

```bash
brew install docker
brew install docker-compose
```

**Windows:**

- Download [Docker Desktop](https://www.docker.com/products/docker-desktop)
- Instalar e reiniciar

**Linux:**

```bash
sudo apt update
sudo apt install docker.io docker-compose
sudo usermod -aG docker $USER
```

### Verificar Instalação

```bash
docker --version
# Docker version 24.0.0+

docker-compose --version
# Docker Compose version 2.20.0+
```

## 🚀 Docker Compose

### Estrutura do `docker-compose.yml`

```yaml
version: '3.8'

services:
  postgres:
    image: postgres:15-alpine
    container_name: feedback-postgres
    environment:
      POSTGRES_DB: feedback_db
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    ports:
      - '5432:5432'
    volumes:
      - postgres_data:/var/lib/postgresql/data

  backend:
    build:
      context: .
      dockerfile: packages/backend/Dockerfile
    container_name: feedback-backend
    ports:
      - '3001:3001'
    environment:
      DATABASE_URL: 'postgresql://postgres:postgres@postgres:5432/feedback_db'
      NODE_ENV: development
      JWT_SECRET: dev-secret-change-in-production
    depends_on:
      - postgres
    volumes:
      - ./packages/backend:/app/packages/backend
      - /app/packages/backend/node_modules

  frontend:
    build:
      context: .
      dockerfile: packages/frontend/Dockerfile
    container_name: feedback-frontend
    ports:
      - '3000:3000'
    environment:
      NEXT_PUBLIC_API_URL: 'http://localhost:3001/api'
    depends_on:
      - backend
    volumes:
      - ./packages/frontend:/app/packages/frontend
      - /app/packages/frontend/.next

volumes:
  postgres_data:
    driver: local
```

## 🔧 Comandos Básicos

### Iniciar Todos os Serviços

```bash
# Iniciar em background
docker-compose up -d

# Iniciar com logs visíveis
docker-compose up

# Iniciar serviço específico
docker-compose up -d postgres
docker-compose up -d backend
docker-compose up -d frontend
```

### Parar Serviços

```bash
# Parar todos
docker-compose down

# Parar e remover volumes (CUIDADO!)
docker-compose down -v

# Parar serviço específico
docker-compose stop backend
```

### Ver Status

```bash
# Status de todos os containers
docker-compose ps

# Logs de todos os serviços
docker-compose logs -f

# Logs de serviço específico
docker-compose logs -f backend
docker-compose logs -f frontend
docker-compose logs -f postgres
```

### Executar Comandos em Container

```bash
# Shell interativo no backend
docker-compose exec backend bash

# Executar comando específico
docker-compose exec backend npm list

# Executar Prisma migrations
docker-compose exec backend npx prisma migrate deploy

# Shell no database
docker-compose exec postgres psql -U postgres -d feedback_db
```

### Rebuild

```bash
# Rebuild imagens após mudanças em Dockerfile
docker-compose up -d --build

# Rebuild serviço específico
docker-compose up -d --build backend

# Force rebuild mesmo sem mudanças
docker-compose build --no-cache
```

## 🔍 Verificações Comuns

### Verificar Conectividade do Backend ao Database

```bash
docker-compose exec backend npm run test:db-connection

# Ou manualmente via SQL
docker-compose exec postgres psql -U postgres -d feedback_db -c "\dt"
```

### Acessar Serviços

```bash
# Frontend
open http://localhost:3000

# Backend
curl http://localhost:3001/api/health

# Database
docker-compose exec postgres psql -U postgres -d feedback_db
```

### Limpar Dados do Database

```bash
# ⚠️ CUIDADO: Deleta todos os dados!
docker-compose down -v
docker-compose up -d postgres

# Aplicar migrations novamente
docker-compose exec backend npx prisma migrate deploy
```

## 🐛 Troubleshooting

### Erro: "Port 3000 is already allocated"

```bash
# Verificar qual processo usa a porta
lsof -i :3000

# Matar o processo
kill -9 <PID>

# Ou usar porta diferente
docker-compose -p feedback-alt up -d
```

### Erro: "Port 5432 is already allocated" (Postgres local já rodando)

Comum em máquinas que já têm um PostgreSQL nativo instalado (o `docker-compose.yml` mapeia `5432:5432`).

```bash
# Verificar o que já está usando a porta
netstat -ano | findstr :5432   # Windows
lsof -i :5432                  # macOS/Linux
```

Sem mexer no Postgres nativo, suba só o container em outra porta do host:

```bash
docker run -d --name feedback-postgres \
  -e POSTGRES_USER=admin -e POSTGRES_PASSWORD=secret -e POSTGRES_DB=monorepo_db \
  -p 5433:5432 postgres:15-alpine

docker run -d --name feedback-redis -p 6379:6379 redis:7-alpine
```

E aponte `packages/backend/.env.local` pro novo endereço:

```env
DATABASE_URL="postgresql://admin:secret@localhost:5433/monorepo_db"
REDIS_URL="redis://localhost:6379"
```

### Erro: "Cannot connect to Docker daemon"

```bash
# Linux: Iniciar Docker daemon
sudo systemctl start docker

# macOS: Reiniciar Docker Desktop
# Windows: Reiniciar Docker Desktop
```

### Backend não alcança o Database

```bash
# Verificar network
docker network ls

# Verificar containers e IPs
docker-compose exec backend ping postgres

# Verificar variáveis de ambiente
docker-compose exec backend env | grep DATABASE_URL
```

### Frontend não alcança o Backend

```bash
# Verificar comunicação
docker-compose exec frontend curl http://backend:3001/api/health

# Verificar variável NEXT_PUBLIC_API_URL
docker-compose exec frontend env | grep API_URL
```

### Espaço em disco cheio

```bash
# Remover containers parados
docker container prune

# Remover imagens não usadas
docker image prune

# Limpar tudo (cuidado!)
docker system prune -a
```

### Database não inicia

```bash
# Ver logs
docker-compose logs postgres

# Remover volume e reconstruir
docker-compose down -v
docker-compose up -d postgres

# Esperar por health check
docker-compose up -d postgres --wait
```

## ✅ Boas Práticas

### 1. Use `.dockerignore`

```bash
# packages/backend/.dockerignore
node_modules
npm-debug.log
dist
.env.local
.git
```

### 2. Multi-stage Builds

```dockerfile
# ✓ Imagem final menor
FROM node:20-alpine AS builder
COPY . .
RUN yarn install && yarn build

FROM node:20-alpine
COPY --from=builder /app/dist ./dist
CMD ["node", "dist/main.js"]
```

### 3. Health Checks

```yaml
services:
  backend:
    healthcheck:
      test: ['CMD', 'curl', '-f', 'http://localhost:3001/api/health']
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 40s
```

### 4. Environment Secrets

```bash
# ❌ Evitar em docker-compose.yml
environment:
  JWT_SECRET: seu_secret_aqui

# ✓ Usar arquivo .env
# .env
JWT_SECRET=seu_secret_aqui

# Referenciar em docker-compose.yml
environment:
  JWT_SECRET: ${JWT_SECRET}
```

### 5. Volumes para Desenvolvimento

```yaml
services:
  backend:
    volumes:
      # Hot reload em desenvolvimento
      - ./packages/backend:/app/packages/backend
      # Preservar node_modules
      - /app/packages/backend/node_modules
```

### 6. Resource Limits

```yaml
services:
  backend:
    resources:
      limits:
        cpus: '0.5'
        memory: 512M
      reservations:
        cpus: '0.25'
        memory: 256M
```

## 📊 Monitoramento

### Ver Uso de Recursos

```bash
# CPU, Memória, IO, Network
docker stats

# Específico
docker stats feedback-backend

# Parar monitoramento
Ctrl + C
```

### Inspecionar Container

```bash
# Detalhes completos
docker inspect feedback-backend

# Apenas informações de rede
docker inspect -f '{{.NetworkSettings}}' feedback-backend
```

## 🔐 Segurança

### Em Desenvolvimento

```yaml
# ✓ OK para dev (sem production secrets)
environment:
  DATABASE_URL: 'postgresql://user:pass@postgres:5432/db'
  NODE_ENV: development
```

### Em Produção

```yaml
# ❌ NÃO fazer
environment:
  JWT_SECRET: seu_secret_real_aqui

# ✓ Usar Docker secrets (Swarm/Kubernetes)
# ou variáveis de ambiente do host
```

## 📚 Referências

- [Docker Compose Documentation](https://docs.docker.com/compose/)
- [Docker Best Practices](https://docs.docker.com/develop/dev-best-practices/)
- [Node.js Docker Guide](https://nodejs.org/en/docs/guides/nodejs-docker-webapp/)
- [Next.js Docker](https://nextjs.org/docs/deployment/docker)

## 🆘 Suporte

Para problemas com Docker:

```bash
# Verificar versão e sistema
docker version

# Logs de erros
docker logs -f <container-id>

# Usar modo debug
docker-compose --verbose up

# Recriar tudo do zero
docker system prune -a
docker-compose up -d --build
```
