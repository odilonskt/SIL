# Turborepo - Diagrama Visual

## 📊 Arquitetura do Monorepo

```
┌─────────────────────────────────────────────────────────────────┐
│                    PROJETO FEEDBACK PRO                          │
│                     (Root Workspace)                             │
├─────────────────────────────────────────────────────────────────┤
│                                                                   │
│  ┌─────────────────────────────┐   ┌──────────────────────────┐ │
│  │   packages/backend          │   │  packages/frontend       │ │
│  │   (NestJS + Prisma)         │   │  (Next.js + React)       │ │
│  │                             │   │                          │ │
│  │  • src/modules/             │   │  • src/app/              │ │
│  │  • src/config/              │   │  • src/components/       │ │
│  │  • prisma/                  │   │  • src/lib/              │ │
│  │  • test/                    │   │  • src/hooks/            │ │
│  │  • Dockerfile               │   │  • Dockerfile            │ │
│  │  • package.json             │   │  • package.json          │ │
│  │                             │   │                          │ │
│  │  yarn dev:backend           │   │  yarn dev:frontend       │ │
│  │  → localhost:3001           │   │  → localhost:3000        │ │
│  │                             │   │                          │ │
│  └─────────────────────────────┘   └──────────────────────────┘ │
│                                                                   │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │                   node_modules/ (Root)                      ││
│  │   typescript, eslint, prettier, turborepo, yarn...          ││
│  └─────────────────────────────────────────────────────────────┘│
│                                                                   │
└─────────────────────────────────────────────────────────────────┘
```

---

## 🚀 Fluxo de Execução: `yarn dev`

```
┌────────────────────────────────────┐
│  yarn dev (root)                   │
└────────────┬───────────────────────┘
             │
             ▼
    ┌────────────────────────────┐
    │ Turbo detecta tarefas      │
    │ em turbo.json              │
    └────────┬───────────────────┘
             │
             ├─ dev (no cache)
             ├─ persistent: true
             ├─ parallel: true
             │
             ▼
    ┌────────────────────────────┐
    │ Executa em paralelo        │
    └────────┬───────────────────┘
             │
    ┌────────┴────────┐
    │                 │
    ▼                 ▼
┌─────────────┐  ┌──────────────┐
│   Backend   │  │   Frontend   │
│  dev:start  │  │  next dev    │
│   NestJS    │  │   Next.js    │
│  hot reload │  │  hot reload  │
│ :3001 ready │  │ :3000 ready  │
└─────────────┘  └──────────────┘
```

---

## 🔨 Fluxo de Build: `yarn build`

```
┌─────────────────────────────┐
│  yarn build (root)          │
└──────────────┬──────────────┘
               │
               ▼
    ┌──────────────────────────┐
    │ Turbo analisa dependências
    │ (dependsOn: ["^build"])  │
    └──────────┬───────────────┘
               │
               ▼
    ┌──────────────────────────┐
    │ Backend tem ZERO deps    │
    │ Frontend depende Backend │
    └──────────┬───────────────┘
               │
    ┌──────────┴──────────┐
    │                     │
    ▼                     ▼
┌──────────────┐  ┌─────────────────────┐
│   Backend    │  │   Aguarda Backend   │
│  Build #1    │  │    terminar         │
│              │  │                     │
│ nest build   │  │                     │
│ → dist/      │  │                     │
│              │  │                     │
│   ✓ Done     │  │     ✓ Backend OK    │
└──────────────┘  │                     │
                  │   Frontend Build    │
                  │   next build        │
                  │   → .next/          │
                  │                     │
                  │   ✓ Done            │
                  └─────────────────────┘
```

---

## 💾 Cache Strategy

```
First Build:
┌────────────────────────────────┐
│  yarn build (sem cache)        │
│                                │
│  Backend: 12s + Frontend: 8s   │
│  = 20s total                   │
│                                │
│  Turbo cria hash:              │
│  ├─ Conteúdo backend/          │
│  ├─ Conteúdo frontend/         │
│  ├─ package.json               │
│  ├─ Node version               │
│  └─ Environment vars           │
│                                │
│  Salva em .turbo/cache/        │
└────────────────────────────────┘

Second Build (nada mudou):
┌────────────────────────────────┐
│  yarn build (com cache)        │
│                                │
│  Hash == Hash anterior ✓       │
│  Reutiliza .turbo/cache/       │
│                                │
│  Backend: 0.1s (from cache!)   │
│  Frontend: 0.2s (from cache!)  │
│  = 0.3s total (instantâneo!)   │
└────────────────────────────────┘
```

---

## 📦 Yarn Workspaces - Estrutura de Dependências

```
Root (package.json)
│
├─ workspaces: ["packages/*"]
│
├─ dependencies:
│  └─ typescript, eslint, prettier, turbo
│
├─ packages/backend/
│  ├─ package.json
│  └─ dependencies:
│     ├─ @nestjs/common
│     ├─ prisma
│     ├─ redis
│     └─ postgres
│
└─ packages/frontend/
   ├─ package.json
   └─ dependencies:
      ├─ react
      ├─ next
      ├─ tailwindcss
      └─ @projeto/backend (workspace:*)
```

**Instalação:**
```
yarn install
↓
Yarn analisa workspaces
↓
├─ Root node_modules/ ← Compartilhado
├─ packages/backend/node_modules/ ← Específico
└─ packages/frontend/node_modules/ ← Específico
```

---

## 🐳 Docker + Turborepo

```
Host Machine:
┌─────────────────────────────────┐
│  docker compose up -d           │
│  ├─ Backend service             │
│  ├─ Frontend service            │
│  ├─ PostgreSQL service          │
│  └─ Redis service               │
└────────────┬────────────────────┘
             │
    ┌────────┴──────────┬──────────────┬──────────┐
    │                   │              │          │
    ▼                   ▼              ▼          ▼
Backend Container  Frontend Container Postgres  Redis
│                  │                  │         │
├─ /app            ├─ /app            │         │
│  ├─ package.json │  ├─ package.json │         │
│  ├─ src/         │  ├─ src/         │         │
│  └─ ...          │  └─ ...          │         │
│                  │                  │         │
├─ yarn dev:backend│─ yarn dev:frontend         │
│ NestJS :3001    │ Next.js :3000             │
│                 │                            │
│ (hot reload via bind mount: .:/app)         │
│
└────────────────────────────────────────────────┘
```

---

## 🔄 Task Dependency Graph

```
Exemplo: yarn test

test
  ├─ dependsOn: ["^build"]
  │
  └─ Antes de rodar test, rodar build em todas as deps

Ordem de execução:
┌──────────────────┐
│ Build Backend    │  (sem dependências)
└────────┬─────────┘
         │
    ┌────▼──────────────┐
    │ Build Frontend    │  (depends Backend)
    └────┬──────────────┘
         │
    ┌────▼──────────────┐
    │ Test Backend      │  (depois de build)
    └──────────────────┘
    ┌──────────────────┐
    │ Test Frontend     │  (depois de build)
    └──────────────────┘

Tempo total: Sequential (max de todas as branches)
Não Paralelo: porque test depende de build pronto
```

---

## 📊 Task Execution Timeline

```
Parallelization vs Sequential:

yarn dev (parallel):
  0s ─┬─ Backend dev ─────────────→ (persistent)
     └─ Frontend dev ───────────→ (persistent)

yarn build (smart order):
  0s ─ Backend build ──────┐
                           ├─ Frontend build ──┐
                                               └─ Done

yarn test (with dependencies):
  0s ─ Backend build ──┐
     └─ Frontend build ─┤
                        ├─ Backend test ──┐
                        │                  └─ Done
                        └─ Frontend test ──┘
```

---

## 🔍 Como Turbo Detecta Mudanças

```
Arquivo alterado:
┌──────────────────────────────┐
│  packages/backend/src/        │
│  modules/auth/auth.ts        │
│  (código alterado)           │
└──────────────────────────────┘
         │
         ▼
┌──────────────────────────────┐
│ Turbo recalcula hash         │
│ ├─ backend/ conteúdo mudou   │
│ ├─ Hash anterior: abc123     │
│ ├─ Hash novo: xyz789         │
│ └─ Cache invalidado! ✗       │
└──────────────────────────────┘
         │
         ▼
┌──────────────────────────────┐
│ Próximo build ignora cache   │
│ e recompila backend          │
└──────────────────────────────┘
```

---

## 📈 Ganhos de Performance

```
Projeto sem Turborepo (scripts sequenciais):

yarn build
├─ cd packages/backend && yarn build    (15s)
├─ cd packages/frontend && yarn build   (10s)
────────────────────────────────────────
Total: 25s

┌─────────────────────────────────┐
│ Primeira vez: 25s               │
│ Segunda vez (sem mudança): 25s  │ ← Sem cache!
└─────────────────────────────────┘
```

```
Projeto COM Turborepo:

yarn build
├─ Backend build (paralelo)      (15s)
├─ Frontend build (paralelo)     (10s)  ← Espera Backend
────────────────────────────────────────
Total: 15s (foi 25s!)

┌─────────────────────────────────┐
│ Primeira vez: 15s               │
│ Segunda vez (sem mudança): 0.3s │ ← COM cache! 🚀
└─────────────────────────────────┘
```

**Ganho:** ~50x mais rápido em rebuilds!

---

## 🧠 Resumo Mental

**Turborepo = Intelligent Task Runner**

```
1. Analisa dependências
   ↓
2. Executa na ordem correta
   ↓
3. Paralela quando possível
   ↓
4. Cacheia resultados
   ↓
5. Reutiliza cache se nada mudou
   ↓
6. Ganho massivo de performance
```

**Sem Turborepo:** "Execute todos os builds sempre"
**Com Turborepo:** "Execute apenas o que mudou, em paralelo, com cache"
