# NX Guide - Como Roda o Projeto

Este projeto usa **Turborepo** (antes chamado Vercel Monorepo) para orquestrar múltiplos pacotes (backend + frontend) com cache inteligente e paralelização.

> ⚠️ **Nota:** O arquivo `nx.json` não existe, mas `turbo.json` existe. Este projeto usa **Turborepo**, não NX clássico. Eles são similares em conceito.

---

## 🏗️ Estrutura do Monorepo

```
projeto-feedback-prod/
├── packages/
│   ├── backend/          # NestJS API
│   │   ├── src/
│   │   │   ├── modules/  # 15+ feature modules
│   │   │   ├── config/   # Env validation (Zod)
│   │   │   └── app.module.ts
│   │   ├── prisma/       # Database schema
│   │   ├── test/         # E2E tests
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   └── frontend/         # Next.js App Router
│       ├── src/
│       │   ├── app/      # Routes
│       │   ├── components/
│       │   ├── lib/
│       │   └── hooks/
│       ├── Dockerfile
│       ├── package.json
│       ├── tsconfig.json
│       └── next.config.js
│
├── turbo.json            # Configuração Turborepo (task orchestration)
├── package.json          # Root workspace
├── yarn.lock             # Dependências compartilhadas
├── docker-compose.yml    # Multi-service local dev
└── Makefile              # Convenience commands
```

---

## 🔧 Yarn Workspaces

O projeto usa **Yarn Workspaces** para gerenciar dependências compartilhadas.

### `package.json` (root)

```json
{
  "private": true,
  "workspaces": [
    "packages/*"
  ],
  "scripts": {
    "dev": "turbo run dev --parallel",
    "build": "turbo run build",
    "test": "turbo run test",
    "lint": "turbo run lint",
    "type-check": "turbo run type-check"
  }
}
```

**O que significa:**
- `private: true` - Não publicar no npm
- `workspaces: ["packages/*"]` - Yarn gerencia `packages/backend` e `packages/frontend` como workspaces
- Dependências compartilhadas instaladas em `/node_modules` (root)
- Dependências específicas instaladas em `packages/*/node_modules`

---

## 🚀 Como Rodar com Turbo

### 1️⃣ **Instalar Dependências**

```bash
yarn install
```

O que faz:
- Instala dependências de todos os workspaces
- Cria `/node_modules` no root (dependências compartilhadas)
- Cria `/node_modules` em cada `packages/*/` (dependências específicas)

---

### 2️⃣ **Rodar em Desenvolvimento** (Local - sem Docker)

```bash
yarn dev
```

**Configurado em `turbo.json`:**
```json
{
  "tasks": {
    "dev": {
      "cache": false,
      "persistent": true,
      "parallel": true
    }
  }
}
```

**O que faz:**
- Executa `yarn dev` em ambos os packages **em paralelo**
  - Backend: `cd packages/backend && yarn dev` → NestJS hot-reload na porta 3001
  - Frontend: `cd packages/frontend && yarn dev` → Next.js hot-reload na porta 3000
- Não cacheia (porque é desenvolvimento com hot-reload)
- Streams de log aparecem no terminal

**Output típico:**
```
 EEEEE  ████████████  Loading workspace tasks
 EEE    ████████████  Preparing cache
 EEE    ████████████  Remapping paths

backend:dev  ▲ [nest] 12:34:56 PM - Starting Nest application...
frontend:dev ▲ Ready in 2.3s
```

---

### 3️⃣ **Build para Produção**

```bash
yarn build
```

**Configurado em `turbo.json`:**
```json
{
  "tasks": {
    "build": {
      "outputs": [
        "packages/backend/dist",
        "packages/frontend/.next"
      ],
      "cache": true,
      "dependsOn": ["^build"]
    }
  }
}
```

**O que faz:**
- Respeita dependências (`dependsOn: ["^build"]`)
  1. NestJS compila antes (porque Next.js pode precisar da API)
  2. Next.js compila depois
- Cacheia outputs (`dist/`, `.next/`)
- Se nada mudou, reutiliza build anterior

**Outputs:**
- Backend: `packages/backend/dist/` → código JavaScript compilado
- Frontend: `packages/frontend/.next/` → página Next.js otimizada

---

### 4️⃣ **Testes**

```bash
# Todos os testes
yarn test

# Teste específico
cd packages/backend
yarn test --testPathPattern=auth
```

**Configurado em `turbo.json`:**
```json
{
  "tasks": {
    "test": {
      "cache": true,
      "outputs": ["coverage"],
      "dependsOn": ["^build"]
    }
  }
}
```

---

### 5️⃣ **Lint & Format**

```bash
yarn lint           # Checa estilo
yarn lint:fix       # Corrige automaticamente
yarn format         # Prettier
yarn format:check   # Verifica sem alterar
yarn type-check     # tsc --noEmit (sem gerar arquivos)
```

---

## 📦 Dependências Compartilhadas vs Específicas

### Compartilhadas (Root)

```bash
# Instala em /node_modules (root)
yarn add -W typescript
```

**Para que:**
- TypeScript, Eslint, Prettier, etc. — ferramentas de desenvolvimento usadas por todos
- Garantir mesma versão em todo o monorepo

---

### Específicas (Workspace)

```bash
# Instala em packages/backend/node_modules
cd packages/backend
yarn add @nestjs/common

# Ou direto:
yarn workspace @projeto/backend add express
```

**Para que:**
- @nestjs/common → backend only
- react, next → frontend only
- express → um package específico

---

## 🔄 Como Turbo Funciona (Internamente)

### 1. **Análise de Dependências**

Turbo lê `package.json` de cada workspace:

```
Frontend package.json:
  "dependencies": { "next": "...", "@projeto/shared": "workspace:*" }

Backend package.json:
  "dependencies": { "@nestjs/common": "...", "@projeto/shared": "workspace:*" }
```

Turbo detecta: **Frontend depende de Backend** (através de shared).

---

### 2. **Ordem de Execução**

Para `yarn build`:
1. ✅ Build Backend (sem dependências)
2. ✅ Build Frontend (depende de Backend pronto)

Para `yarn test`:
1. ✅ Build Backend
2. ✅ Build Frontend
3. ✅ Test Backend
4. ✅ Test Frontend

---

### 3. **Caching**

Turbo cria hash baseado em:
- Conteúdo dos arquivos
- Dependências
- Versão do Node
- Variáveis de ambiente

Se hash não mudou → **usa cache anterior** (instantâneo).

```bash
yarn build
# Primeira vez: 45 segundos

yarn build
# Segunda vez (nada mudou): 0.3 segundos (from cache!)
```

---

### 4. **Paralelização**

Turbo executa tarefas **em paralelo quando possível**:

```
yarn dev              # Backend + Frontend rodando simultaneamente

yarn build            # Se não houver dependência, paralelo; se houver, sequencial
```

---

## 🐳 Como Roda com Docker

```bash
docker compose up -d
```

**Estrutura:**

```yaml
services:
  postgres:  # Database
    image: postgres:16-alpine
    port: 5433

  redis:     # Cache & Queue
    image: redis:7-alpine
    port: 6379

  backend:   # NestJS (Turborepo)
    build:
      context: .
      dockerfile: packages/backend/Dockerfile
      target: development
    command: yarn dev:backend
    port: 3001
    depends_on: [postgres, redis]

  frontend:  # Next.js (Turborepo)
    build:
      context: .
      dockerfile: packages/frontend/Dockerfile
      target: development
    command: yarn dev:frontend
    port: 3000
    depends_on: [backend]
```

**Como funciona:**

1. **Build Context**: `.` (raiz do repo)
   - Dockerfile tem acesso a `packages/backend`, `packages/frontend`, `package.json`, etc.

2. **Multi-stage Dockerfile**:
   ```dockerfile
   FROM node:20-alpine AS base
   WORKDIR /app
   
   # Copiar files
   COPY . .
   RUN yarn install
   
   FROM base AS development
   CMD ["yarn", "dev:backend"]  # ou dev:frontend
   ```

3. **Hot-reload**:
   - Bind mount: `.:/app` → arquivos locais sync com container
   - NestJS/Next.js watcham mudanças e recompilam

---

## 📊 `turbo.json` Explicado

```json
{
  "globalDependencies": ["**/.env.local", "**/tsconfig.json"],
  "pipeline": {
    "dev": {
      "cache": false,
      "persistent": true,
      "parallel": true
    },
    "build": {
      "outputs": ["packages/backend/dist", "packages/frontend/.next"],
      "cache": true,
      "dependsOn": ["^build"]
    },
    "test": {
      "cache": true,
      "outputs": ["coverage"],
      "dependsOn": ["^build"]
    },
    "lint": {
      "cache": true,
      "outputs": [".eslintcache"]
    },
    "type-check": {
      "cache": true
    }
  }
}
```

**Campos:**

| Campo | Significado |
|-------|-------------|
| `cache` | Reutilizar outputs anteriores |
| `persistent` | Não terminar após sucesso (daemon) |
| `parallel` | Rodar múltiplos workspaces ao mesmo tempo |
| `outputs` | Arquivos/pastas que são cacheados |
| `dependsOn` | Depender de outras tarefas (`^` = dep no workspace) |
| `globalDependencies` | Reconhecer mudanças nestes arquivos como invalidar cache |

---

## 🔧 Troubleshooting

### Problema: "Cannot find module '@projeto/backend'"

**Causa:** Workspace não está na lista de workspaces do `package.json`

**Solução:**
```json
// package.json (root)
{
  "workspaces": [
    "packages/*"   // Garanta que backend e frontend estão aqui
  ]
}
```

---

### Problema: "Port 3000/3001 already in use"

**Local (sem Docker):**
```bash
# Matar processo
lsof -i :3000
kill -9 <PID>
```

**Com Docker:**
```bash
docker compose down
docker compose up -d
```

---

### Problema: Cache desatualizado

```bash
# Limpar cache
turbo prune --scope=@projeto/backend
rm -rf .turbo

# Rodar sem cache
turbo run build --no-cache
```

---

### Problema: Turbo não reconhece mudança

```bash
# Forçar rebuild
turbo run build --force
```

---

## 📚 Comandos Rápidos

```bash
# Development
yarn dev                    # Backend + Frontend

# Build
yarn build                  # Build both (com cache)
yarn build --no-cache      # Ignore cache

# Testing
yarn test                   # Test all
yarn test --watch         # Watch mode
yarn test:cov             # Coverage report

# Linting
yarn lint                  # Check style
yarn lint:fix              # Auto-fix
yarn format                # Prettier
yarn type-check            # TypeScript

# Database (Backend)
cd packages/backend
yarn prisma:generate       # Generate Prisma client
yarn db:migrate           # Run migrations
yarn db:seed              # Seed database
yarn db:studio            # Prisma Studio UI

# Docker
docker compose up -d       # Start all services
docker compose logs -f     # Follow logs
docker compose down        # Stop all
```

---

## 🎯 Best Practices

### 1. **Mantenha Workspaces Independentes**
```bash
# ✅ OK - dentro do workspace
cd packages/backend
yarn add express

# ❌ Evite - instalar tudo no root
cd ..
yarn add express
```

### 2. **Use Turbo para Automatizar**
```bash
# ✅ Deixe Turbo gerenciar ordem
yarn build

# ❌ Evite compilar manualmente
cd packages/backend && yarn build
cd ../frontend && yarn build
```

### 3. **Respeite as Dependências**
```json
// packages/frontend/package.json
{
  "dependencies": {
    "next": "...",
    "@projeto/backend": "workspace:*"  // ✅ Explícito
  }
}
```

### 4. **Não Commite `node_modules`**
```bash
# .gitignore já tem
node_modules/
**/node_modules/
```

---

## 📖 Recursos

- [Turborepo Docs](https://turbo.build/)
- [Yarn Workspaces](https://classic.yarnpkg.com/en/docs/workspaces/)
- [NestJS Docs](https://docs.nestjs.com/)
- [Next.js Docs](https://nextjs.org/docs)

---

## Resumo

| Aspecto | Local (sem Docker) | Docker |
|--------|-------------------|--------|
| **Comando** | `yarn dev` | `docker compose up -d` |
| **Backend** | localhost:3001 | localhost:3001 |
| **Frontend** | localhost:3000 | localhost:3000 |
| **Database** | Precisa rodar PostgreSQL localmente | Container postgres:5433 |
| **Redis** | Precisa rodar Redis localmente | Container redis:6379 |
| **Hot-reload** | ✅ Instantâneo | ✅ Via bind mount |
| **Isolamento** | Sem isolamento (pode conflitar) | ✅ Isolado |
| **Setup** | `yarn install` | `docker compose up -d` |

---

**Status:** ✅ Pronto para produção  
**Última atualização:** 2026-09-23
