# 📖 Referência Rápida de Comandos

Guia rápido de comandos para desenvolvimento e deploy.

## 🚀 Rodar em Produção (Simultânea)

### ✅ Opção 1: Docker Compose (RECOMENDADO)

```bash
# Setup inicial
cp .env.production.example .env.production
# Editar .env.production com valores reais

# Start (com um comando!)
make deploy
# ou
bash scripts/prod.sh docker:up

# Ver status
make docker:status
bash scripts/prod.sh status

# Ver logs
make docker:logs
bash scripts/prod.sh docker:logs

# Parar
make docker:down
bash scripts/prod.sh docker:down
```

### Opção 2: Makefile

```bash
# Deploy completo
make full-deploy

# Ou passo a passo
make build              # Build front + back
make docker-rebuild     # Rebuild images
make docker-up          # Start containers

# Monitoramento
make health             # Health check
make status             # Ver status
make docker-logs        # Ver logs
```

### Opção 3: Script Produção

```bash
# Comparar com scripts/dev.sh, mas para produção
./scripts/prod.sh help          # Ver ajuda
./scripts/prod.sh build         # Build de produção
./scripts/prod.sh docker:up     # Docker up
./scripts/prod.sh deploy        # Build + start
./scripts/prod.sh full-deploy   # Tudo do zero
./scripts/prod.sh status        # Ver status
./scripts/prod.sh health        # Health check
./scripts/prod.sh docker:logs   # Ver logs
```

## 🔄 Comparação: Desenvolvimento vs Produção

### Desenvolvimento

```bash
# Opção 1: Turbo (local)
yarn dev
make dev

# Opção 2: Docker
docker-compose up
make dev:docker

# Opção 3: Manual
./scripts/dev.sh dev
```

**Resultado**: Frontend em http://localhost:3000, Backend em http://localhost:3001

### Produção

```bash
# Docker (recomendado)
docker-compose -f docker-compose.prod.yml up -d
make deploy
bash scripts/prod.sh docker:up

# Local (sem Docker)
bash scripts/prod.sh build
bash scripts/prod.sh start

# Makefile
make full-deploy
```

**Resultado**: Mesmas portas, mas otimizado para produção

## 📋 Tabela de Comandos

| Tarefa              | Comando                     | Alternativas                                                                    |
| ------------------- | --------------------------- | ------------------------------------------------------------------------------- |
| **DESENVOLVIMENTO** |                             |                                                                                 |
| Rodar dev local     | `make dev`                  | `yarn dev`, `./scripts/dev.sh dev`                                                      |
| Frontend            | `make dev:frontend`         | `cd packages/frontend && yarn dev`                                              |
| Backend             | `make dev:backend`          | `cd packages/backend && yarn dev`                                               |
| Docker dev          | `make dev:docker`           | `docker-compose up`                                                             |
| **PRODUÇÃO**        |                             |                                                                                 |
| Build completo      | `make build:prod`           | `bash scripts/prod.sh build`, `bash scripts/prod.sh build`                                      |
| Docker up           | `make docker:up`            | `bash scripts/prod.sh docker:up`, `docker-compose -f docker-compose.prod.yml up -d`     |
| Docker down         | `make docker:down`          | `bash scripts/prod.sh docker:down`                                                      |
| Deploy (tudo)       | `make deploy`               | `bash scripts/prod.sh deploy`                                                           |
| Full deploy         | `make full-deploy`          | `bash scripts/prod.sh full-deploy`                                                      |
| **TESTES**          |                             |                                                                                 |
| Tests               | `make test`                 | `yarn test`, `turbo run test`                                                   |
| Test watch          | `make test-watch`           | `yarn test:watch`                                                               |
| Test coverage       | `make test-cov`             | `yarn test:cov`                                                                 |
| **LINTING**         |                             |                                                                                 |
| Lint                | `make lint`                 | `turbo run lint`, `yarn lint`                                                   |
| Lint fix            | `make lint-fix`             | `turbo run lint -- --fix`                                                       |
| Format              | `make format`               | `prettier --write .`                                                            |
| Type check          | `make type-check`           | `tsc --noEmit`                                                                  |
| **DATABASE**        |                             |                                                                                 |
| Migrate             | `make db:migrate`           | `cd packages/backend && npx prisma migrate dev`                                 |
| Push schema         | `make db:push`              | `npx prisma db push`                                                            |
| Studio              | `make db:studio`            | `cd packages/backend && npx prisma studio`                                      |
| **MONITORAMENTO**   |                             |                                                                                 |
| Status              | `make status`               | `bash scripts/prod.sh status`                                                           |
| Health              | `make health`               | `bash scripts/prod.sh health`                                                           |
| Logs                | `make docker:logs`          | `bash scripts/prod.sh docker:logs`, `docker-compose -f docker-compose.prod.yml logs -f` |
| Logs backend        | `make docker:logs-backend`  | `docker-compose -f docker-compose.prod.yml logs -f backend`                     |
| Logs frontend       | `make docker:logs-frontend` | `docker-compose -f docker-compose.prod.yml logs -f frontend`                    |
| **MAINTENANCE**     |                             |                                                                                 |
| Clean               | `make clean`                | `bash scripts/prod.sh clean`                                                            |
| Audit               | `make audit`                | `yarn audit`                                                                    |
| Update deps         | `make update-deps`          | `yarn upgrade-interactive`                                                      |

## 🎯 Fluxo Típico de Desenvolvimento

```bash
# 1. Setup inicial
yarn install
cp packages/backend/.env.example packages/backend/.env.local
cp packages/frontend/.env.example packages/frontend/.env.local

# 2. Database
make db:migrate     # Criar tables
make db:studio      # Ver dados (opcional)

# 3. Desenvolvimento
make dev            # Frontend + Backend juntos

# 4. Testes antes de commit
make lint           # Verificar linting
make type-check     # Verificar tipos
make test           # Rodar testes

# 5. Commit (com mensagem convencional)
git add .
git commit -m "feat(module): descrição"

# 6. Push
git push origin feature/minha-feature
```

## 🚀 Fluxo Típico de Deploy

```bash
# 1. Preparação
cp .env.production.example .env.production
# Editar .env.production

# 2. Build local (teste)
make build:prod

# 3. Docker setup
make docker:rebuild

# 4. Deploy
make docker:up

# 5. Verify
make health
make docker:logs

# 6. Se algo deu errado
make docker:down
# Corrigir
make docker:up
```

## 📊 Exemplo: Deploy Simultâneo em Prod

### Com um só comando:

```bash
make deploy
```

Isto executa:

1. ✅ Build backend NestJS
2. ✅ Build frontend Next.js
3. ✅ Docker up - inicia containers
4. ✅ Migrations - aplica DB changes
5. ✅ Frontend → http://localhost:3000
6. ✅ Backend → http://localhost:3001

### Ou passo a passo:

```bash
# Step 1: Build
bash scripts/prod.sh build

# Step 2: Docker up
bash scripts/prod.sh docker:up

# Step 3: Check
bash scripts/prod.sh health
bash scripts/prod.sh status
```

## 🔍 Verificação Rápida

```bash
# Frontend respondendo?
curl http://localhost:3000

# Backend respondendo?
curl http://localhost:3001/api/health

# Containers rodando?
docker-compose -f docker-compose.prod.yml ps

# Database conectando?
docker-compose -f docker-compose.prod.yml exec postgres pg_isready

# Logs mostrando erros?
docker-compose -f docker-compose.prod.yml logs --tail 50
```

## 💡 Dicas

### Use Makefile quando possível

```bash
make <comando>  # Mais simples e consistente
```

### Scripts para mais controle

```bash
./scripts/prod.sh <comando>   # Mais opções e flexibilidade
./scripts/dev.sh <comando>    # Desenvolvimento
```

### Docker para consistência

```bash
docker-compose up     # Desenvolvimento
docker-compose -f docker-compose.prod.yml up    # Produção
```

## 🚨 Erros Comuns

| Erro                        | Solução                                                      |
| --------------------------- | ------------------------------------------------------------ |
| `Port 3000 already in use`  | Mudar porta ou `sudo lsof -i :3000 \| kill -9`               |
| `can't connect to database` | Verificar DATABASE_URL em `.env.production`                  |
| `JWT token invalid`         | Fazer login novamente (JWT_SECRET pode ter mudado)           |
| `Image not found`           | `docker-compose -f docker-compose.prod.yml build --no-cache` |
| `Permission denied`         | `chmod +x scripts/prod.sh scripts/dev.sh`                                    |

## 📞 Ajuda

```bash
# Ver ajuda dos scripts
./scripts/prod.sh help
./scripts/dev.sh help

# Ver todos os comandos Make
make help

# Ver status geral
make status
make health
```

## 🔗 Arquivos Relacionados

- [DEPLOY.md](DEPLOY.md) - Guia completo de deploy
- [DOCKER.md](DOCKER.md) - Docker Compose detalhado
- [DOCUMENTATION.md](DOCUMENTATION.md) - Índice de toda documentação
- [CODE_STANDARDS.md](CODE_STANDARDS.md) - Padrões de código
- [GIT_FLOW.md](GIT_FLOW.md) - Git Flow workflow

---

**Última atualização**: 2024
**Versão**: 1.0.0
