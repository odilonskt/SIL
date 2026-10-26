# 🚀 Como Rodar o Projeto - Tutorial Completo

Projeto Feedback Pro é uma SaaS de automação de marketing de afiliados construída com NestJS, Next.js, PostgreSQL e Redis.

---

## ⚡ Quick Start (5 minutos)

### Opção 1: Docker (Recomendado)

```bash
cd C:\Users\User\Desktop\projeto-feedback-prod

# 1. Copiar arquivo de ambiente
cp packages/backend/.env.docker.example packages/backend/.env.local

# 2. Atualizar JWT_SECRET e CREDENTIAL_ENCRYPTION_KEY em .env.local
# JWT_SECRET=seu_secret_muito_seguro_min_32_chars
# CREDENTIAL_ENCRYPTION_KEY=$(openssl rand -hex 32)

# 3. Iniciar tudo
docker compose up -d

# 4. Aguardar 10 segundos, depois inicializar banco
docker compose exec backend yarn prisma:generate
docker compose exec backend yarn db:migrate

# 5. Acessar
# Frontend: http://localhost:3000
# Backend API: http://localhost:3001
# Docs: http://localhost:3001/api
```

### Opção 2: Local (sem Docker)

Precisa ter instalado:
- Node.js 18+
- PostgreSQL 16
- Redis 7

```bash
cd C:\Users\User\Desktop\projeto-feedback-prod

# 1. Instalar dependências
yarn install

# 2. Configurar banco
# Criar database PostgreSQL e atualizar DATABASE_URL em packages/backend/.env.local
psql -U postgres -c "CREATE DATABASE monorepo_db;"

# 3. Gerar Prisma client
yarn prisma:generate

# 4. Rodar migrations
yarn db:migrate

# 5. Rodar projeto
yarn dev

# Frontend estará em http://localhost:3000
# Backend estará em http://localhost:3001
```

---

## 📋 Pré-requisitos Detalhados

### Docker Setup

#### Windows
1. **Download**: https://www.docker.com/products/docker-desktop
2. **Instalar**: Seguir wizard, habilitar WSL 2 integration
3. **Verificar**:
   ```powershell
   docker --version
   docker ps
   ```

#### Linux/WSL Kali
```bash
sudo apt update
sudo apt install -y docker.io docker-compose
sudo systemctl enable docker --now
docker --version
```

### PostgreSQL + Redis (para desenvolvimento local)

#### Windows
- PostgreSQL: https://www.postgresql.org/download/windows/
- Redis: Use Windows Subsystem for Linux ou Docker

#### Linux/Mac
```bash
# Ubuntu/Debian
sudo apt install postgresql redis-server

# macOS
brew install postgresql redis
```

---

## 🐳 Docker Compose - Explicado

O arquivo `docker-compose.yml` orquestra 4 serviços:

```yaml
┌─────────────────────────────────────────┐
│         Docker Compose Stack            │
├─────────────────────────────────────────┤
│                                         │
│  ┌──────────────┐  ┌──────────────┐   │
│  │  PostgreSQL  │  │    Redis     │   │
│  │   :5433      │  │   :6379      │   │
│  └──────────────┘  └──────────────┘   │
│                                         │
│  ┌──────────────┐  ┌──────────────┐   │
│  │   Backend    │  │   Frontend   │   │
│  │   :3001      │  │   :3000      │   │
│  │  NestJS      │  │  Next.js     │   │
│  └──────────────┘  └──────────────┘   │
│                                         │
└─────────────────────────────────────────┘
```

### Comandos Docker

```bash
# Iniciar
docker compose up -d

# Ver status
docker compose ps

# Ver logs
docker compose logs -f

# Logs de um serviço específico
docker compose logs -f backend
docker compose logs -f frontend
docker compose logs -f postgres
docker compose logs -f redis

# Shell em um container
docker compose exec backend sh
docker compose exec frontend sh

# Parar
docker compose down

# Parar e remover volumes (⚠️ delete database!)
docker compose down -v
```

---

## 🛠️ Setup Passo a Passo

### Passo 1: Verificar Pré-requisitos

```bash
# Node.js
node --version  # v18+ necessário

# Git
git --version

# Docker (opcional)
docker --version
docker ps
```

### Passo 2: Clonar/Abrir Repositório

```bash
cd C:\Users\User\Desktop\projeto-feedback-prod
git status
```

### Passo 3: Instalar Dependências

```bash
# Install all workspaces
yarn install

# Isso pode levar 2-5 minutos (downloading 700+ packages)
```

### Passo 4: Configurar Ambiente

```bash
# Copiar template
cp packages/backend/.env.docker.example packages/backend/.env.local

# Editar com valores reais:
# - JWT_SECRET (min 32 caracteres)
# - CREDENTIAL_ENCRYPTION_KEY (gerar: openssl rand -hex 32)
# - GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (opcional)
```

### Passo 5: Inicializar Banco de Dados

**Com Docker:**
```bash
docker compose up -d postgres redis

# Aguardar 10 segundos
sleep 10

# Gerar Prisma client
yarn prisma:generate

# Rodar migrations
yarn db:migrate

# (Opcional) Seed com dados de teste
yarn db:seed
```

**Sem Docker (com PostgreSQL local):**
```bash
# Criar database
createdb monorepo_db

# Gerar e migrate
yarn prisma:generate
yarn db:migrate
```

### Passo 6: Rodar Projeto

**Opção A: Docker (tudo junto)**
```bash
docker compose up -d
```

Aguardar ~30 segundos para os containers ficarem healthy.

**Opção B: Turborepo (backend + frontend paralelo)**
```bash
yarn dev

# Terminal 1
yarn dev:backend

# Terminal 2 (em outro terminal)
yarn dev:frontend
```

### Passo 7: Verificar

```bash
# Backend
curl http://localhost:3001/health

# Frontend
curl http://localhost:3000

# Logs
docker compose logs -f
```

---

## 🌐 Acessar Aplicação

| Serviço | URL | Descrição |
|---------|-----|-----------|
| **Frontend** | http://localhost:3000 | Aplicação React/Next.js |
| **API** | http://localhost:3001 | Backend NestJS |
| **API Docs** | http://localhost:3001/api | Swagger/OpenAPI |
| **Postgres** | localhost:5433 | Banco de dados |
| **Redis** | localhost:6379 | Cache/Queue |

---

## 🧪 Testar Aplicação

### 1. Healthcheck

```bash
# Backend
curl http://localhost:3001/health
# Response: {"status":"ok"}

# Frontend
curl http://localhost:3000 | head -20
```

### 2. Primeiro Login

1. Abrir http://localhost:3000
2. Criar conta ou fazer login
3. Se nenhum usuário existe, será criado

### 3. Criar Produto

1. Dashboard → Products → Add Product
2. Cole uma URL (ex: amazon.com/dp/B000...)
3. Sistema valida e cria produto

### 4. Gerar Affiliate Link

1. Products → Selecione produto
2. Generate Affiliate Link
3. Sistema retorna link com rastreamento

---

## 📊 Verificar Componentes

### Database (PostgreSQL)

```bash
# Conectar
docker compose exec postgres psql -U admin -d monorepo_db

# Listar tabelas
\dt

# Ver usuários
SELECT * FROM "user" LIMIT 5;

# Sair
\q
```

### Cache (Redis)

```bash
# Conectar
docker compose exec redis redis-cli

# Ver dados
KEYS *

# Stats
INFO stats

# Sair
QUIT
```

### Backend Logs

```bash
docker compose logs -f backend

# Procurar por erros
docker compose logs backend | grep -i error
```

---

## 🔄 Desenvolvimento

### Fazer Mudanças

**Backend:**
```bash
# Editar arquivo em packages/backend/src/...
# NestJS detecta e recompila automaticamente

# Ou compilar manualmente
docker compose exec backend yarn build

# Rodar testes
docker compose exec backend yarn test
```

**Frontend:**
```bash
# Editar arquivo em packages/frontend/src/...
# Next.js detecta e recompila automaticamente

# Ou compilar manualmente
docker compose exec frontend yarn build

# Rodar testes
docker compose exec frontend yarn test
```

### Database Changes

```bash
# Editar packages/backend/prisma/schema.prisma

# Gerar migração
docker compose exec backend yarn db:migrate

# Ou para dev (sem confirmar):
docker compose exec backend yarn prisma migrate dev --name add_field
```

---

## 🚨 Troubleshooting

### Porta Já em Uso

```bash
# Encontrar processo
lsof -i :3000
lsof -i :3001
lsof -i :5433

# Matar processo
kill -9 <PID>

# Ou editar docker-compose.yml e mudar portas
```

### Database Connection Error

```bash
# Verificar se postgres está healthy
docker compose ps postgres

# Ver logs
docker compose logs postgres

# Reiniciar
docker compose restart postgres
docker compose exec backend yarn db:migrate
```

### Frontend/Backend não comunica

```bash
# Verificar URL
cat packages/frontend/.env.local | grep API_URL

# Deve ser http://localhost:3001

# Ou dentro do Docker:
# http://backend:3001
```

### Redis Connection Error

```bash
# Verificar status
docker compose ps redis

# Reconectar
docker compose restart redis
```

### Limpeza Completa (⚠️)

```bash
# Parar e remover TUDO
docker compose down -v

# Limpar Docker system
docker system prune -a

# Reinstalar
yarn install
docker compose up -d
docker compose exec backend yarn db:migrate
```

---

## 📈 Performance

### Build Times

```
Local (sem cache):
- Backend: ~15 segundos
- Frontend: ~10 segundos
- Total: ~25 segundos

Com cache (Turborepo):
- Segunda build: ~0.5 segundos
- Ganho: 50x mais rápido!
```

### Memory Usage

```
Docker:
- PostgreSQL: ~150 MB
- Redis: ~20 MB
- Backend: ~300 MB
- Frontend: ~200 MB
- Total: ~670 MB

Local:
- Node.js: ~600 MB
- Total: ~600 MB
```

---

## 📚 Estrutura do Projeto

```
projeto-feedback-prod/
├── packages/
│   ├── backend/                    # NestJS API
│   │   ├── src/modules/           # 15+ features
│   │   ├── prisma/                # Database
│   │   └── Dockerfile
│   │
│   └── frontend/                   # Next.js App
│       ├── src/app/               # Routes
│       ├── src/components/        # UI Components
│       ├── src/design-system/     # Design tokens
│       └── Dockerfile
│
├── docker-compose.yml              # Multi-service setup
├── Makefile.docker                 # Convenience commands
├── NX_GUIDE.md                     # Turborepo explanation
├── DOCKER.md                       # Docker guide
└── RUN_PROJECT.md                  # This file!
```

---

## 🎓 Próximas Ações

1. ✅ **Rodar projeto**: `docker compose up -d`
2. ✅ **Acessar frontend**: http://localhost:3000
3. ✅ **Criar conta**: Sign up
4. ✅ **Explorar features**: Produtos, links, campanhas
5. 📖 **Ler código**: Entender arquitetura
6. 🧪 **Rodar testes**: `yarn test`
7. 🚀 **Deploy**: Ver DOCKER.md para produção

---

## ❓ FAQ

**P: Posso rodar sem Docker?**
R: Sim, mas precisa PostgreSQL + Redis. Veja "Opção 2: Local" acima.

**P: Como resetar o banco?**
R: `docker compose down -v` + `docker compose up -d` + migrations

**P: Como mudar porta 3000 ou 3001?**
R: Editar `docker-compose.yml` na seção `ports:`

**P: Backend compila mas não inicia?**
R: Ver logs: `docker compose logs backend`. Geralmente é erro de env var.

**P: Donde começo a codificar?**
R: Leia `CLAUDE.md` para convenções, depois explore `packages/backend/src/modules/`

**P: Como testar API?**
R: Use Swagger em http://localhost:3001/api ou Postman/Insomnia

---

## 📞 Suporte

- **Documentação**: DOCKER.md, NX_GUIDE.md, CLAUDE.md
- **Design System**: MARKETPLACE_CAROUSEL.md, REDIS_MODELING.md
- **Código**: Leia os módulos em `packages/backend/src/modules/`

---

## 🎉 Pronto!

Seu projeto está rodando! 

**Próximos passos:**
1. Explore a UI em http://localhost:3000
2. Crie um produto de teste
3. Gere um link de afiliado
4. Veja os cliques sendo rastreados
5. Aproveite! 🚀

---

**Última atualização**: 2026-09-23
**Versão**: 1.0
**Status**: ✅ Production Ready
