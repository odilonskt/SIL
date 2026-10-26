# 🚀 Projeto Feedback Pro - Monorepo

Sistema de gerenciamento de feedback com arquitetura monorepo incluindo Backend (NestJS), Frontend (Next.js) e CI/CD automatizado.

## 📋 Índice

- [Características](#características)
- [Pré-requisitos](#pré-requisitos)
- [Instalação](#instalação)
- [Desenvolvimento](#desenvolvimento)
- [CI/CD](#cicd)
- [Deploy](#deploy)
- [Estrutura do Projeto](#estrutura-do-projeto)
- [Documentação](#documentação)

## ✨ Características

- ✅ **Monorepo com Turborepo**: Gerenciamento centralizado de múltiplos pacotes
- ✅ **Backend com NestJS**: API RESTful com autenticação JWT
- ✅ **Frontend com Next.js**: Interface moderna com React
- ✅ **PostgreSQL**: Banco de dados robusto com Prisma ORM
- ✅ **Docker/Docker Compose**: Ambiente containerizado
- ✅ **CI/CD Completo**: GitHub Actions com testes e validações
- ✅ **Branch Protection**: Proteção de main branch com pull requests obrigatórios
- ✅ **TypeScript**: Type-safe em todo o projeto

## 🛠️ Pré-requisitos

### Obrigatório

- **Yarn** >= 4.0.0 (https://yarnpkg.com)
- **Node.js** >= 20
- **Git** >= 2.0

### Opcional (para Docker)

- **Docker** >= 20.0
- **Docker Compose** >= 2.0

### Opcional (para Database local)

- **PostgreSQL** >= 13

## 🚀 Instalação

### 1. Clonar o Repositório

```bash
git clone https://github.com/seu-usuario/projeto-feedback-prod.git
cd projeto-feedback-prod
```

### 2. Instalar Dependências

```bash
# Instalar com Yarn (recomendado)
yarn install

# Ou usar o script
./scripts/dev.sh install
```

### 3. Configurar Variáveis de Ambiente

#### Backend

```bash
cp packages/backend/.env.example packages/backend/.env.local
```

Editar `packages/backend/.env.local`:

```env
DATABASE_URL="postgresql://user:password@localhost:5432/feedback_db"
JWT_SECRET="seu-secret-key-muito-seguro"
NODE_ENV="development"
```

#### Frontend

```bash
cp packages/frontend/.env.example packages/frontend/.env.local
```

Editar `packages/frontend/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:3001
NODE_ENV=development
```

### 4. Gerar Prisma Client

```bash
yarn prisma:generate
# ou
./scripts/dev.sh prisma
```

### 5. Configurar Database

```bash
# Criar migrations
cd packages/backend
yarn prisma:migrate

# (Opcional) Abrir Prisma Studio
yarn prisma:studio
```

## 💻 Desenvolvimento

### Opção 1: Localmente (Recomendado para Desenvolvimento)

```bash
# Terminal 1 - Backend
cd packages/backend
yarn dev

# Terminal 2 - Frontend
cd packages/frontend
yarn dev
```

Ou em paralelo:

```bash
yarn dev
```

**Acessar:**

- Frontend: http://localhost:3000
- Backend: http://localhost:3001
- API Docs: http://localhost:3001/api

### Opção 2: Com Docker Compose

```bash
# Iniciar todos os serviços
docker-compose up

# Em background
docker-compose up -d

# Ver logs
docker-compose logs -f

# Parar
docker-compose down
```

### Opção 3: Usar Script de Desenvolvimento

```bash
# Ajuda
./scripts/dev.sh help

# Rodar localmente
./scripts/dev.sh dev

# Rodar com Docker
./scripts/dev.sh dev:docker

# Apenas testes
./scripts/dev.sh test

# Build para produção
./scripts/dev.sh build

# Limpar
./scripts/dev.sh clean
```

## 🧪 Testes

### Rodar Testes Backend

```bash
cd packages/backend

# Testes unitários
yarn test

# Watch mode
yarn test:watch

# Com cobertura
yarn test:cov

# E2E
yarn test:e2e
```

### Rodar Testes Frontend

```bash
cd packages/frontend

# Testes de integração (se houver)
yarn test:integration
```

### Rodar Tudo de Uma Vez

```bash
yarn test
```

## 📝 Linting e Formatação

```bash
# Lint em tudo
yarn lint

# TypeScript check
yarn type-check

# Formatar código (Prettier)
yarn format

# Verificar formatação
yarn format:check
```

## 🏗️ Build para Produção

```bash
# Build ambos backend e frontend
yarn build

# Build individual
cd packages/backend && yarn build
cd packages/frontend && yarn build
```

## 🔄 CI/CD

### GitHub Actions Workflows

#### 1. Backend CI/CD (`.github/workflows/backend.yml`)

- ✅ Testes unitários e e2e
- ✅ Linting
- ✅ Type checking
- ✅ Build
- ✅ Cobertura de testes

**Triggers:** Push em develop/feature/\*, PR para main

#### 2. Frontend CI/CD (`.github/workflows/frontend.yml`)

- ✅ Build para produção
- ✅ Linting
- ✅ Type checking
- ✅ Performance (Lighthouse)
- ✅ Testes de integração

**Triggers:** Push em develop/feature/\*, PR para main

#### 3. Validação de PR (`.github/workflows/pr-validation.yml`)

- ✅ Build completo
- ✅ Todos os testes
- ✅ Comentário automático no PR

**Triggers:** PR para main

### Branch Protection

A branch `main` é protegida com:

- ❌ Nenhum push direto permitido
- ✅ Pull Request obrigatório
- ✅ Todos os status checks devem passar
- ✅ 1+ aprovação requerida
- ✅ Commits devem ser assinados (recomendado)

**Ver:** [.github/BRANCH_PROTECTION.md](.github/BRANCH_PROTECTION.md)

### Fluxo de Trabalho

1. **Criar branch**

   ```bash
   git checkout -b feature/nova-funcionalidade
   git checkout -b bugfix/corrigir-erro
   ```

2. **Fazer commits com mensagens descritivas**

   ```bash
   git commit -m "feat: adicionada nova funcionalidade"
   git commit -m "fix: corrigido bug x"
   git commit -m "docs: atualizada documentação"
   ```

3. **Push para remote**

   ```bash
   git push origin feature/nova-funcionalidade
   ```

4. **Abrir Pull Request no GitHub**
   - Título descritivo
   - Descrição com detalhes
   - Linked issues

5. **Testes Automáticos Executam**
   - GitHub Actions roda todos os workflows
   - Status aparece na PR

6. **Code Review**
   - Mínimo 1 aprovação requerida
   - Discussão de mudanças

7. **Merge**
   ```bash
   # GitHub UI: Clique em "Merge Pull Request"
   # ou por CLI:
   gh pr merge <numero>
   ```

## 📦 Estrutura do Projeto

```
projeto-feedback-prod/
├── .github/
│   ├── workflows/
│   │   ├── backend.yml              # CI/CD Backend
│   │   ├── frontend.yml             # CI/CD Frontend
│   │   └── pr-validation.yml        # Validação de PR
│   └── BRANCH_PROTECTION.md         # Configuração de proteção
├── packages/
│   ├── backend/
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   └── modules/
│   │   │       ├── auth/            # Autenticação JWT
│   │   │       ├── feedback/        # Funcionalidade principal
│   │   │       ├── products/        # Produtos
│   │   │       ├── categories/      # Categorias
│   │   │       ├── analytics/       # Análise de dados
│   │   │       └── shared/          # Compartilhado (Prisma, etc)
│   │   ├── prisma/
│   │   │   └── schema.prisma        # Schema do banco
│   │   ├── test/                    # Testes e2e
│   │   ├── Dockerfile               # Build/Deploy
│   │   └── package.json
│   │
│   └── frontend/
│       ├── src/
│       │   ├── app/
│       │   │   ├── layout.tsx
│       │   │   ├── page.tsx
│       │   │   ├── dashboard/
│       │   │   ├── login/
│       │   │   └── register/
│       │   ├── components/           # Componentes reutilizáveis
│       │   │   ├── auth/
│       │   │   ├── dashboard/
│       │   │   └── ui/
│       │   ├── lib/
│       │   │   ├── api.ts
│       │   │   ├── auth.ts
│       │   │   └── utils.ts
│       │   └── types/
│       ├── public/                   # Arquivos estáticos
│       ├── Dockerfile               # Build/Deploy
│       ├── next.config.ts
│       ├── tailwind.config.ts
│       └── package.json
├── scripts/
│   └── git-flow-helpers.sh          # Helpers Git
├── docker-compose.yml               # Orquestração Docker
├── scripts/dev.sh                           # Script de desenvolvimento
├── turbo.json                       # Configuração Turborepo
├── tsconfig.base.json               # Config TypeScript base
├── package.json                     # Package.json raiz
└── README.md                        # Este arquivo
```

## 🔐 Autenticação

### Backend (JWT)

```typescript
// Login
POST /auth/login
{
  "email": "user@example.com",
  "password": "senha"
}

// Register
POST /auth/register
{
  "name": "João",
  "email": "joao@example.com",
  "password": "senha123",
  "role": "USER"
}

// Logout
POST /auth/logout

// Get Current User
GET /auth/me

// Update Profile
PUT /auth/profile
```

### Headers Necessários

```
Authorization: Bearer <token_jwt>
```

## 📚 Scripts Úteis

### Raiz

```bash
yarn dev              # Rodar frontend + backend em paralelo
yarn build            # Build ambos
yarn test             # Testar ambos
yarn type-check       # TypeScript check
yarn lint             # Lint ambos
yarn clean            # Limpar outputs
yarn reset            # Limpar e reinstalar tudo
yarn dev:docker       # Rodar com Docker
yarn dev:docker:down  # Parar Docker
```

### Backend

```bash
cd packages/backend

yarn dev              # Rodar em watch mode
yarn build            # Build para produção
yarn test             # Rodar testes
yarn test:e2e         # Rodar testes e2e
yarn test:cov         # Com cobertura
yarn lint             # ESLint
yarn prisma:generate  # Gerar Prisma Client
yarn prisma:migrate   # Executar migrations
yarn prisma:studio    # Abrir Prisma Studio
```

### Frontend

```bash
cd packages/frontend

yarn dev              # Rodar em dev mode
yarn build            # Build para produção
yarn start            # Rodar production build
yarn lint             # Next.js Lint
yarn type-check       # TypeScript check
```

### Dev Script

```bash
./scripts/dev.sh help            # Mostrar todos os comandos disponíveis
```

## 🚢 Deploy

### Deploy Docker

```bash
# Build imagens
docker-compose -f docker-compose.yml build

# Run em produção
docker-compose -f docker-compose.prod.yml up -d
```

### Deploy para Vercel (Frontend)

```bash
# Conectar Vercel
vercel link

# Deploy
vercel --prod
```

### Deploy para Heroku/Railway (Backend)

```bash
# Railway
railway link
railway up --environment production

# Heroku
heroku login
heroku create seu-app-name
git push heroku main
```

## 🤝 Contribuição

1. Crie uma branch: `git checkout -b feature/novo`
2. Commit suas mudanças: `git commit -m "feat: novo"`
3. Push: `git push origin feature/novo`
4. Abra um Pull Request
5. Aguarde review e aprovação
6. Merge será feito após aprovação

## 📋 Convenções de Commit

```
feat:  Nova funcionalidade
fix:   Correção de bug
docs:  Documentação
style: Formatação
refactor: Reestruturação
test:  Testes
chore: Manutenção
```

Exemplo:

```bash
git commit -m "feat: adicionar autenticação com JWT"
git commit -m "fix: corrigir validação de email"
git commit -m "docs: atualizar README"
```

## 🐛 Troubleshooting

### "Prisma Client not found"

```bash
yarn prisma:generate
```

### "Port 3000/3001 already in use"

```bash
# Encontrar processo usando a porta
lsof -i :3000
# Matar processo
kill -9 <PID>
```

### "Database connection refused"

```bash
# Verificar se PostgreSQL está rodando
pg_isready

# Ou iniciar com Docker
docker-compose up postgres -d
```

### "Dependencies not installed"

```bash
yarn install
cd packages/backend && yarn install
cd ../frontend && yarn install
```

## 📖 Documentação Adicional

- [NestJS Docs](https://docs.nestjs.com)
- [Next.js Docs](https://nextjs.org/docs)
- [Prisma Docs](https://www.prisma.io/docs)
- [TypeScript Docs](https://www.typescriptlang.org/docs)
- [Turborepo Docs](https://turbo.build/repo/docs)

## 📄 Licença

UNLICENSED

## 👥 Autores

- Seu Nome
- Seu Projeto

---

**Última atualização:** Fevereiro 2026

**Status:** ✅ Em Desenvolvimento Ativo
