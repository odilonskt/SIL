#!/bin/bash

# 🚀 produção Script - Frontend + Backend em Produção

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# 🎨 Cores para output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# ============ FUNÇÕES AUXILIARES ============

print_header() {
  echo -e "${BLUE}╔════════════════════════════════════════╗${NC}"
  echo -e "${BLUE}║ $1${NC}"
  echo -e "${BLUE}╚════════════════════════════════════════╝${NC}"
}

print_success() {
  echo -e "${GREEN}✅ $1${NC}"
}

print_error() {
  echo -e "${RED}❌ $1${NC}"
}

print_warning() {
  echo -e "${YELLOW}⚠️  $1${NC}"
}

print_info() {
  echo -e "${BLUE}ℹ️  $1${NC}"
}

# ============ MAIN COMMANDS ============

show_help() {
  cat << 'EOF'

🚀 Produção - Frontend + Backend Simultâneos

COMANDOS:

  build              Fazer build de produção (front + back)
  start              Iniciar aplicação em produção (após build)
  docker:up          Iniciar com Docker Compose produção
  docker:down        Parar containers e remover
  docker:logs        Ver logs dos containers
  docker:rebuild     Rebuild Docker images
  status             Ver status da aplicação
  check              Verificar variáveis de ambiente
  health             Health check dos serviços
  deploy             Build + Start tudo
  full-deploy        Build + Docker up com volumes
  clean              Limpar arquivos de produção
  help               Mostrar esta mensagem

EXEMPLOS:

  # Build de produção
  ./scripts/prod.sh build

  # Iniciar aplicação
  ./scripts/prod.sh start

  # Docker Compose (recomendado para produção)
  ./scripts/prod.sh docker:up

  # Deploy completo
  ./scripts/prod.sh deploy

  # Ver logs
  ./scripts/prod.sh docker:logs

EOF
}

# Build de produção
build_production() {
  print_header "🏗️  Building para Produção"

  print_info "Instalando dependências..."
  yarn install

  print_info "Backend: Build NestJS..."
  cd "$PROJECT_ROOT/packages/backend"
  yarn build
  cd "$PROJECT_ROOT"
  print_success "Backend build concluído"

  print_info "Frontend: Build Next.js..."
  cd "$PROJECT_ROOT/packages/frontend"
  yarn build
  cd "$PROJECT_ROOT"
  print_success "Frontend build concluído"

  print_success "Build de produção concluído com sucesso! 🎉"
}

# Iniciar aplicação (local, sem Docker)
start_production() {
  print_header "🚀 Iniciando em Produção"

  if [ ! -d "$PROJECT_ROOT/packages/backend/dist" ]; then
    print_warning "Backend não foi compilado. Executando build..."
    build_production
  fi

  if [ ! -d "$PROJECT_ROOT/packages/frontend/.next" ]; then
    print_warning "Frontend não foi compilado. Executando build..."
    build_production
  fi

  print_info "Iniciando Backend e Frontend em paralelo..."

  # Iniciar backend em background
  cd "$PROJECT_ROOT/packages/backend"
  NODE_ENV=production yarn start &
  BACKEND_PID=$!
  print_success "Backend inicializado (PID: $BACKEND_PID)"

  # Iniciar frontend em background
  cd "$PROJECT_ROOT/packages/frontend"
  NEXT_PUBLIC_ENV=production yarn start &
  FRONTEND_PID=$!
  print_success "Frontend inicializado (PID: $FRONTEND_PID)"

  cd "$PROJECT_ROOT"

  print_success "✅ Aplicação iniciada em produção!"
  print_info "Backend: http://localhost:3001"
  print_info "Frontend: http://localhost:3000"
  print_info "Process IDs: Backend=$BACKEND_PID, Frontend=$FRONTEND_PID"

  # Aguardar interrupção
  trap "kill $BACKEND_PID $FRONTEND_PID" EXIT
  wait
}

# Docker Compose - produção
docker_up() {
  print_header "🐳 Docker Compose - Produção"

  if [ ! -f .env.production ]; then
    print_warning ".env.production não encontrado"
    print_info "Criando a partir de .env.example..."
    cp .env.production.example .env.production 2>/dev/null || print_error "Arquivo .env.production.example não encontrado"
  fi

  # As migrations rodam no serviço `migrate` (prisma migrate deploy), que o backend aguarda com
  # `depends_on: condition: service_completed_successfully`. Se a migração falhar, o `up` sai com erro
  # e, por causa do `set -e`, o script aborta aqui: o backend novo nunca recebe tráfego com schema antigo.
  print_info "Iniciando containers (migrations rodam antes do backend subir)..."
  if ! docker-compose -f docker-compose.prod.yml up -d; then
    print_error "Falha ao subir o stack (migração falhou ou serviço não ficou pronto)"
    print_info "Veja: docker-compose -f docker-compose.prod.yml logs migrate"
    exit 1
  fi

  print_success "✅ Aplicação pronta em produção!"
  print_info "Frontend: http://localhost:3000"
  print_info "Backend: http://localhost:3001"
}

# Docker Compose - parar
docker_down() {
  print_header "🛑 Parando Docker Compose"

  docker-compose -f docker-compose.prod.yml down

  print_success "Containers parados e removidos"
}

# Docker Compose - logs
docker_logs() {
  print_info "Logs dos containers (pressione Ctrl+C para sair)..."
  docker-compose -f docker-compose.prod.yml logs -f
}

# Docker Compose - rebuild
docker_rebuild() {
  print_header "🔨 Rebuild Docker Images"

  print_info "Removendo containers..."
  docker-compose -f docker-compose.prod.yml down

  print_info "Reconstruindo imagens..."
  docker-compose -f docker-compose.prod.yml build --no-cache

  print_success "Imagens reconstruídas!"
  print_info "Execute './scripts/prod.sh docker:up' para iniciar"
}

# Status
check_status() {
  print_header "📊 Status da Aplicação"

  if docker-compose -f docker-compose.prod.yml ps 2>/dev/null | grep -q "Up"; then
    print_success "Containers estão rodando"
    docker-compose -f docker-compose.prod.yml ps
  else
    print_warning "Containers não estão rodando"
    print_info "Execute './scripts/prod.sh docker:up' para iniciar"
  fi
}

# Verificar variáveis de ambiente
check_env() {
  print_header "🔍 Verificando Variáveis de Ambiente"

  local required_vars=(
    "DATABASE_URL"
    "JWT_SECRET"
    "NODE_ENV"
    "NEXT_PUBLIC_API_URL"
  )

  local missing=0

  for var in "${required_vars[@]}"; do
    if [ -z "${!var}" ]; then
      print_warning "$var não está definida"
      ((missing++))
    else
      print_success "$var está configurada"
    fi
  done

  if [ $missing -eq 0 ]; then
    print_success "✅ Todas as variáveis requeridas estão configuradas!"
  else
    print_error "$missing variáveis faltando"
    print_info "Crie um arquivo .env.production com as variáveis necessárias"
  fi
}

# Health check
health_check() {
  print_header "🏥 Health Check"

  # Backend
  if curl -s http://localhost:3001/api/v1/status > /dev/null 2>&1; then
    print_success "Backend está saudável ✅"
  else
    print_error "Backend não está respondendo ❌"
  fi

  # Frontend
  if curl -s http://localhost:3000 > /dev/null 2>&1; then
    print_success "Frontend está acessível ✅"
  else
    print_error "Frontend não está acessível ❌"
  fi

  # Database
  if docker-compose -f docker-compose.prod.yml exec -T postgres pg_isready > /dev/null 2>&1; then
    print_success "Database está saudável ✅"
  else
    print_error "Database não está respondendo ❌"
  fi
}

# Deploy completo
full_deploy() {
  print_header "🚀 Deploy Completo"

  print_info "Etapa 1/4: Build de produção..."
  build_production

  print_info "Etapa 2/4: Docker down (limpeza)..."
  docker-compose -f docker-compose.prod.yml down 2>/dev/null || true

  print_info "Etapa 3/4: Rebuild Docker images..."
  docker-compose -f docker-compose.prod.yml build

  print_info "Etapa 4/4: Iniciar containers..."
  docker_up

  print_success "✅ Deploy completo concluído com sucesso! 🎉"
}

# Clean
clean_production() {
  print_header "🧹 Limpando Arquivos de Produção"

  print_info "Removendo build do backend..."
  rm -rf "$PROJECT_ROOT/packages/backend/dist"

  print_info "Removendo build do frontend..."
  rm -rf "$PROJECT_ROOT/packages/frontend/.next"

  print_info "Removendo coverage..."
  rm -rf "$PROJECT_ROOT/packages/backend/coverage"
  rm -rf "$PROJECT_ROOT/packages/frontend/coverage"

  print_success "Limpeza concluída!"
}

# ============ MAIN LOGIC ============

main() {
  case "${1:-help}" in
    build)
      build_production
      ;;
    start)
      start_production
      ;;
    docker:up)
      docker_up
      ;;
    docker:down)
      docker_down
      ;;
    docker:logs)
      docker_logs
      ;;
    docker:rebuild)
      docker_rebuild
      ;;
    status)
      check_status
      ;;
    check)
      check_env
      ;;
    health)
      health_check
      ;;
    deploy)
      build_production
      docker_up
      ;;
    full-deploy)
      full_deploy
      ;;
    clean)
      clean_production
      ;;
    help|--help|-h)
      show_help
      ;;
    *)
      print_error "Comando desconhecido: $1"
      show_help
      exit 1
      ;;
  esac
}

# Executar
main "$@"
