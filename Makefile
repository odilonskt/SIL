# 🏗️  Makefile - Produção & Desenvolvimento

.PHONY: help build start docker-up docker-down docker-logs deploy clean test lint backup restore

# 🎯 Default
help:
	@echo "╔════════════════════════════════════════╗"
	@echo "║  🚀 Projeto Feedback - Makefile        ║"
	@echo "╚════════════════════════════════════════╝"
	@echo ""
	@echo "📦 DESENVOLVIMENTO:"
	@echo "  make dev              - Rodar front+back em desenvolvimento"
	@echo "  make install          - Instalar todas as dependências"
	@echo "  make test             - Rodar testes"
	@echo "  make lint             - Rodar linter"
	@echo "  make type-check       - Type checking TypeScript"
	@echo ""
	@echo "🚀 PRODUÇÃO:"
	@echo "  make build            - Build para produção"
	@echo "  make start            - Iniciar produção (local, sem Docker)"
	@echo "  make docker-build     - Build Docker images"
	@echo "  make docker-up        - Rodar com Docker Compose"
	@echo "  make docker-down      - Parar Docker Compose"
	@echo "  make docker-logs      - Ver logs dos containers"
	@echo "  make docker-rebuild   - Rebuild Docker images"
	@echo "  make deploy           - Build + Docker up"
	@echo "  make full-deploy      - Build + Docker rebuild + up"
	@echo ""
	@echo "🧹 MAINTENANCE:"
	@echo "  make clean            - Limpar build files"
	@echo "  make status           - Status da aplicação"
	@echo "  make health           - Health check"
	@echo "  make db-migrate       - Executar migrations"
	@echo "  make db-studio        - Abrir Prisma Studio"
	@echo "  make backup ARQUIVO=f - pg_dump do Postgres de produção"
	@echo "  make restore ARQUIVO=f CONFIRM_RESTORE=yes - pg_restore (cuidado)"
	@echo ""

# ============ DESENVOLVIMENTO ============

dev:
	@echo "🚀 Iniciando desenvolvimento..."
	@yarn dev

install:
	@echo "📦 Instalando dependências..."
	@yarn install
	@cd packages/backend && yarn install && cd ../..
	@cd packages/frontend && yarn install && cd ../..

test:
	@echo "🧪 Rodando testes..."
	@yarn test

test-watch:
	@echo "👀 Rodando testes em watch mode..."
	@yarn test:watch

test-cov:
	@echo "📊 Rodando testes com coverage..."
	@yarn test:cov

lint:
	@echo "🔍 Rodando linter..."
	@yarn lint

lint-fix:
	@echo "🔧 Fixando erros de lint..."
	@yarn lint -- --fix

type-check:
	@echo "🔐 Type checking..."
	@yarn type-check

format:
	@echo "💅 Formatando código..."
	@yarn format

# ============ PRODUÇÃO ============

build:
	@echo "🏗️  Build para produção..."
	@yarn install
	@cd packages/backend && yarn run build && cd ../..
	@cd packages/frontend && yarn run build && cd ../..
	@echo "✅ Build concluído"

start: build
	@echo "🚀 Iniciando produção..."
	@bash scripts/prod.sh start

docker-build: build
	@echo "🐳 Buildando Docker images..."
	@docker-compose -f docker-compose.prod.yml build

docker-up:
	@echo "🐳 Docker Compose up (produção)..."
	@bash scripts/prod.sh docker:up

docker-down:
	@echo "🛑 Docker Compose down..."
	@bash scripts/prod.sh docker:down

docker-logs:
	@echo "📝 Docker logs..."
	@bash scripts/prod.sh docker:logs

docker-rebuild:
	@echo "🔨 Docker rebuild..."
	@bash scripts/prod.sh docker:rebuild

docker-ps:
	@docker-compose -f docker-compose.prod.yml ps

# ============ DEPLOY ============

deploy: build docker-up
	@echo "✅ Deploy concluído!"

full-deploy:
	@echo "🚀 Full deploy..."
	@bash scripts/prod.sh full-deploy

# ============ MAINTENANCE ============

clean:
	@echo "🧹 Limpando..."
	@bash scripts/prod.sh clean

status:
	@echo "📊 Status..."
	@bash scripts/prod.sh status

health:
	@echo "🏥 Health check..."
	@bash scripts/prod.sh health

check-env:
	@echo "🔍 Verificando variáveis de ambiente..."
	@bash scripts/prod.sh check

db-migrate:
	@echo "📊 Executando migrations..."
	@cd packages/backend && npx prisma migrate dev

db-push:
	@echo "📊 Fazendo push do schema..."
	@cd packages/backend && npx prisma db push

# Backup/restore do Postgres de produção (pg_dump -Fc / pg_restore). Teste antes contra um banco descartável:
# docs/DEPLOY.md, seção "Backup e restauração".
backup:
	@test -n "$(ARQUIVO)" || { echo "Uso: make backup ARQUIVO=backups/db-AAAAMMDD.dump"; exit 1; }
	@bash scripts/db-backup.sh backup "$(ARQUIVO)"

restore:
	@test -n "$(ARQUIVO)" || { echo "Uso: make restore ARQUIVO=backups/db-AAAAMMDD.dump CONFIRM_RESTORE=yes"; exit 1; }
	@bash scripts/db-backup.sh restore "$(ARQUIVO)"

db-studio:
	@echo "📊 Abrindo Prisma Studio..."
	@cd packages/backend && npx prisma studio

db-seed:
	@echo "🌱 Seedando banco de dados..."
	@cd packages/backend && npx prisma db seed

# ============ DOCKER UTILITIES ============

docker-logs-backend:
	@docker-compose -f docker-compose.prod.yml logs -f backend

docker-logs-frontend:
	@docker-compose -f docker-compose.prod.yml logs -f frontend

docker-logs-db:
	@docker-compose -f docker-compose.prod.yml logs -f postgres

docker-exec-backend:
	@docker-compose -f docker-compose.prod.yml exec backend bash

docker-exec-frontend:
	@docker-compose -f docker-compose.prod.yml exec frontend bash

docker-exec-db:
	@docker-compose -f docker-compose.prod.yml exec postgres psql -U postgres -d feedback_db

# ============ UTILITIES ============

update-deps:
	@echo "🔄 Atualizando dependências..."
	@yarn upgrade-interactive

audit:
	@echo "🔍 Auditando vulnerabilidades..."
	@yarn audit

version:
	@echo "📦 Versão do Yarn:"
	@yarn --version
	@echo "📦 Versão do Node:"
	@node --version
	@echo "🐳 Versão do Docker:"
	@docker --version
	@echo "🐳 Versão do Docker Compose:"
	@docker-compose --version
