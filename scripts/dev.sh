#!/bin/bash

# Script para desenvolvimento do Monorepo
# Uso: ./scripts/dev.sh [opção]

set -e

cd "$(dirname "$0")/.."

COLOR_RESET='\033[0m'
COLOR_BLUE='\033[34m'
COLOR_GREEN='\033[32m'
COLOR_YELLOW='\033[33m'
COLOR_RED='\033[31m'

print_header() {
    echo -e "${COLOR_BLUE}========================================${COLOR_RESET}"
    echo -e "${COLOR_BLUE}$1${COLOR_RESET}"
    echo -e "${COLOR_BLUE}========================================${COLOR_RESET}"
}

print_success() {
    echo -e "${COLOR_GREEN}✅ $1${COLOR_RESET}"
}

print_warning() {
    echo -e "${COLOR_YELLOW}⚠️  $1${COLOR_RESET}"
}

print_error() {
    echo -e "${COLOR_RED}❌ $1${COLOR_RESET}"
}

# Verificar se Yarn está instalado
check_yarn() {
    if ! command -v yarn &> /dev/null; then
        print_error "Yarn não está instalado"
        echo "Instale Yarn em: https://yarnpkg.com"
        exit 1
    fi
    print_success "Yarn encontrado: $(yarn --version)"
}

# Instalar dependências
install() {
    print_header "📦 Instalando dependências"
    yarn install
    print_success "Dependências instaladas"
}

# Gerar Prisma Client
prisma_generate() {
    print_header "🗄️  Gerando Prisma Client"
    cd packages/backend
    yarn prisma:generate
    cd ../..
    print_success "Prisma Client gerado"
}

# Rodar desenvolvimento com Docker Compose
dev_docker() {
    print_header "🐳 Iniciando com Docker Compose"
    # env_file do backend no compose (hostnames postgres/redis, portas internas)
    if [ ! -f "packages/backend/.env.docker" ]; then
        print_warning "Criando packages/backend/.env.docker a partir de .env.docker.example (revise os segredos)"
        cp packages/backend/.env.docker.example packages/backend/.env.docker
    fi
    docker-compose up -d
    echo ""
    echo -e "${COLOR_GREEN}🚀 Serviços iniciados:${COLOR_RESET}"
    echo "  📱 Frontend:  http://localhost:3000"
    echo "  🔌 Backend:   http://localhost:3001"
    echo "  🗄️  Database:  postgresql://admin:secret@127.0.0.1:${POSTGRES_HOST_PORT:-5433}/monorepo_db (do host)"
    echo ""
    print_warning "Para parar: docker-compose down"
}

# Rodar desenvolvimento localmente
dev_local() {
    print_header "🚀 Iniciando desenvolvimento local"

    print_warning "Certifique-se de ter PostgreSQL rodando!"
    echo "Esperando 2 segundos..."
    sleep 2

    # Criar arquivos .env se não existirem
    # Backend no host: .env com 127.0.0.1 e as portas publicadas pelo compose (ver docs/DEVELOPMENT.md)
    if [ ! -f "packages/backend/.env" ]; then
        print_warning "Criando packages/backend/.env a partir de .env.example (revise os segredos)"
        cp packages/backend/.env.example packages/backend/.env
    fi

    if [ ! -f "packages/frontend/.env.local" ]; then
        print_warning "Criando .env.local para frontend"
        cat > packages/frontend/.env.local << EOF
NEXT_PUBLIC_API_URL=http://localhost:3001
NODE_ENV=development
EOF
    fi

    echo ""
    echo -e "${COLOR_GREEN}Iniciando serviços:${COLOR_RESET}"
    echo ""

    # Iniciar em paralelo
    (
        cd packages/backend
        print_warning "Backend iniciando na porta 3001..."
        yarn dev
    ) &
    BACKEND_PID=$!

    (
        cd packages/frontend
        print_warning "Frontend iniciando na porta 3000..."
        yarn dev
    ) &
    FRONTEND_PID=$!

    echo ""
    echo -e "${COLOR_GREEN}🚀 Serviços iniciados:${COLOR_RESET}"
    echo "  📱 Frontend:  http://localhost:3000"
    echo "  🔌 Backend:   http://localhost:3001"
    echo ""
    print_warning "Pressione Ctrl+C para parar"
    echo ""

    # Aguardar ambos os processos
    wait $BACKEND_PID $FRONTEND_PID
}

# Rodar testes
test() {
    print_header "🧪 Executando testes"
    yarn test
    print_success "Testes concluídos"
}

# Build para produção
build() {
    print_header "🏗️  Buildando para produção"
    yarn build
    print_success "Build concluído"
}

# Lint
lint() {
    print_header "🔍 Executando linter"
    yarn lint || print_warning "Linter encontrou problemas"
}

# Type check
type_check() {
    print_header "🔤 Verificando tipos"
    yarn type-check || print_warning "Type check encontrou problemas"
}

# Limpar
clean() {
    print_header "🧹 Limpando"
    rm -rf packages/backend/dist
    rm -rf packages/frontend/.next
    rm -rf node_modules
    rm -rf packages/backend/node_modules
    rm -rf packages/frontend/node_modules
    print_success "Limpeza concluída"
}

# Mostrar status do Docker
docker_status() {
    print_header "🐳 Status do Docker Compose"
    docker-compose ps
}

# Parar Docker
docker_down() {
    print_header "🛑 Parando serviços Docker"
    docker-compose down
    print_success "Serviços parados"
}

# Logs Docker
docker_logs() {
    print_header "📋 Logs do Docker Compose"
    docker-compose logs -f
}

# Migrations Prisma
migrations() {
    print_header "🗄️  Gerenciar migrations Prisma"
    cd packages/backend
    npx prisma migrate dev
    cd ../..
}

# Menu de ajuda
show_help() {
    cat << EOF
${COLOR_BLUE}📚 Desenvolvimento do Monorepo${COLOR_RESET}

${COLOR_GREEN}Uso:${COLOR_RESET}
  ./scripts/dev.sh [comando]

${COLOR_GREEN}Comandos:${COLOR_RESET}
  ${COLOR_BLUE}install${COLOR_RESET}          Instalar dependências
  ${COLOR_BLUE}prisma${COLOR_RESET}           Gerar Prisma Client
  ${COLOR_BLUE}dev${COLOR_RESET}              Rodar localmente (backend + frontend)
  ${COLOR_BLUE}dev:docker${COLOR_RESET}       Rodar com Docker Compose
  ${COLOR_BLUE}test${COLOR_RESET}             Executar testes
  ${COLOR_BLUE}build${COLOR_RESET}            Build para produção
  ${COLOR_BLUE}lint${COLOR_RESET}             Executar linter
  ${COLOR_BLUE}type${COLOR_RESET}             Verificar tipos TypeScript
  ${COLOR_BLUE}clean${COLOR_RESET}            Limpar diretórios
  ${COLOR_BLUE}docker:status${COLOR_RESET}    Ver status dos containers
  ${COLOR_BLUE}docker:down${COLOR_RESET}      Parar containers
  ${COLOR_BLUE}docker:logs${COLOR_RESET}      Ver logs em tempo real
  ${COLOR_BLUE}migrations${COLOR_RESET}       Gerenciar migrations Prisma
  ${COLOR_BLUE}help${COLOR_RESET}             Mostrar esta mensagem

${COLOR_GREEN}Exemplos:${COLOR_RESET}
  ./scripts/dev.sh install          # Instalar dependências
  ./scripts/dev.sh dev              # Rodar localmente
  ./scripts/dev.sh dev:docker       # Rodar com Docker
  ./scripts/dev.sh test             # Rodar testes
  ./scripts/dev.sh build            # Build para produção

${COLOR_YELLOW}Requisitos:${COLOR_RESET}
  - Yarn (https://yarnpkg.com)
  - Docker + Docker Compose (para dev:docker)
  - PostgreSQL (para dev local)

EOF
}

# Main
check_yarn

case "${1:-help}" in
    install)
        install
        ;;
    prisma)
        prisma_generate
        ;;
    dev)
        install
        prisma_generate
        dev_local
        ;;
    dev:docker)
        install
        prisma_generate
        dev_docker
        ;;
    test)
        test
        ;;
    build)
        build
        ;;
    lint)
        lint
        ;;
    type)
        type_check
        ;;
    clean)
        clean
        ;;
    docker:status)
        docker_status
        ;;
    docker:down)
        docker_down
        ;;
    docker:logs)
        docker_logs
        ;;
    migrations)
        migrations
        ;;
    help)
        show_help
        ;;
    *)
        print_error "Comando desconhecido: $1"
        show_help
        exit 1
        ;;
esac
