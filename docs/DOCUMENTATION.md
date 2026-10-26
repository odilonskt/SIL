# 📚 Documentação do Projeto

Documentação completa e centralizada para o projeto `projeto-feedback-prod`.

## 🗂️ Índice de Documentação

### 🚀 Iniciando

- **[README.md](../README.md)** - Visão geral do projeto
- **[SETUP.md](SETUP.md)** - Guia de instalação e configuração
- **[ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md)** - Configuração de variáveis de ambiente
- **[DOCKER.md](DOCKER.md)** - Guia completo de Docker e Docker Compose

### 🔌 Desenvolvimento

- **[AUTH.md](AUTH.md)** - Documentação de autenticação JWT
- **[GIT_FLOW.md](GIT_FLOW.md)** - Workflow Git Flow com exemplos
- **[CODE_STANDARDS.md](CODE_STANDARDS.md)** - Padrões de código e convenções
- **[TESTING.md](TESTING.md)** - Guia completo de testes (unit, integration, e2e)
- **[PERFORMANCE.md](PERFORMANCE.md)** - Otimizações e boas práticas de performance

### 🔐 Segurança e Qualidade

- **[SECURITY.md](../SECURITY.md)** - Guia de segurança e boas práticas
- **[.eslintrc.json](../packages/backend/.eslintrc.json)** - Configuração ESLint backend
- **[.eslintrc.json](../packages/frontend/.eslintrc.json)** - Configuração ESLint frontend
- **[.prettierrc.json](../.prettierrc.json)** - Configuração Prettier
- **[.editorconfig](../.editorconfig)** - Configuração EditorConfig

### 🔄 CI/CD

- **[.github/workflows/backend.yml](../.github/workflows/backend.yml)** - Pipeline backend
- **[.github/workflows/frontend.yml](../.github/workflows/frontend.yml)** - Pipeline frontend
- **[.github/workflows/continuous-tests.yml](../.github/workflows/continuous-tests.yml)** - Testes contínuos
- **[.github/workflows/pr-validation.yml](../.github/workflows/pr-validation.yml)** - Validação de PRs
- **[.github/BRANCH_PROTECTION.md](../.github/BRANCH_PROTECTION.md)** - Proteção de branches

---

## 📖 Guias Rápidos

### Para Iniciantes

1. **Ler primeiro**: [README.md](../README.md)
2. **Setup local**: [SETUP.md](SETUP.md)
3. **Ambiente**: [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md)
4. **Docker**: [DOCKER.md](DOCKER.md)
5. **Padrões**: [CODE_STANDARDS.md](CODE_STANDARDS.md)

### Para Desenvolvedores Full-Stack

1. **Autenticação**: [AUTH.md](AUTH.md)
2. **Testes**: [TESTING.md](TESTING.md)
3. **Performance**: [PERFORMANCE.md](PERFORMANCE.md)
4. **Git**: [GIT_FLOW.md](GIT_FLOW.md)

### Para DevOps/SRE

1. **Docker**: [DOCKER.md](DOCKER.md)
2. **CI/CD**: `.github/workflows/`
3. **Variáveis**: [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md)
4. **Segurança**: [SECURITY.md](../SECURITY.md)

### Para Security Team

1. **Segurança**: [SECURITY.md](../SECURITY.md)
2. **Variáveis de Ambiente**: [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md)
3. **Autenticação**: [AUTH.md](AUTH.md)

---

## 🎯 Tarefas Comuns

### Desenvolvimento Local

```bash
# 1. Clonar repositório
git clone <repo-url>
cd projeto-feedback-prod

# 2. Seguir SETUP.md
cat SETUP.md

# 3. Instalar dependências
yarn install

# 4. Configurar variáveis (Ver ENVIRONMENT_VARIABLES.md)
cp packages/backend/.env.example packages/backend/.env.local
cp packages/frontend/.env.example packages/frontend/.env.local

# 5. Executar via Docker (Ver DOCKER.md)
docker-compose up -d

# 6. Ou executar localmente (Ver SETUP.md)
yarn dev
```

### Implementar Feature

```bash
# 1. Ler GIT_FLOW.md para workflow
cat GIT_FLOW.md

# 2. Criar branch com Git Flow
git flow feature start my-feature

# 3. Seguir CODE_STANDARDS.md
cat CODE_STANDARDS.md

# 4. Escrever testes (Ver TESTING.md)
cat TESTING.md

# 5. Verificar segurança (Ver SECURITY.md)
cat SECURITY.md

# 6. Otimizar performance (Ver PERFORMANCE.md)
cat PERFORMANCE.md

# 7. Fazer commit com convenções
git add .
git commit -m "feat(module): description"

# 8. Finalizar feature
git flow feature finish my-feature

# 9. Criar PR (automático no GitHub Flow)
```

### Fazer Deploy

Veja `.github/workflows/` para pipelines automáticas.

### Debugar Problema

1. **Verificar logs**: `docker-compose logs -f <service>`
2. **Verificar banco de dados**: [DOCKER.md](DOCKER.md#verificar-conectividade)
3. **Verificar autenticação**: [AUTH.md](AUTH.md)
4. **Checklist de segurança**: [SECURITY.md](../SECURITY.md#-checklist-de-segurança-pré-deploy)

---

## 📋 Estrutura do Projeto

```
projeto-feedback-prod/
│
├── 📄 Documentação
│   ├── README.md                      # Visão geral
│   ├── SETUP.md                       # Setup
│   ├── AUTH.md                        # Autenticação
│   ├── GIT_FLOW.md                    # Git Workflow
│   ├── CODE_STANDARDS.md              # Padrões
│   ├── TESTING.md                     # Testes
│   ├── SECURITY.md                    # Segurança
│   ├── PERFORMANCE.md                 # Performance
│   ├── ENVIRONMENT_VARIABLES.md       # Variáveis
│   ├── DOCKER.md                      # Docker
│   └── DOCUMENTATION.md               # Este arquivo
│
├── 🔄 CI/CD
│   └── .github/
│       ├── workflows/
│       │   ├── backend.yml
│       │   ├── frontend.yml
│       │   ├── continuous-tests.yml
│       │   └── pr-validation.yml
│       └── BRANCH_PROTECTION.md
│
├── ⚙️ Configuração
│   ├── .editorconfig
│   ├── .prettierrc.json
│   ├── .prettierignore
│   ├── .eslintrc.base.json
│   ├── .gitflow
│   ├── .husky/
│   │   ├── pre-commit
│   │   ├── prepare-commit-msg
│   │   └── .gitignore
│   ├── .lintstagedrc.json
│   ├── commitlint.config.js
│   ├── docker-compose.yml
│   ├── turbo.json
│   └── tsconfig.base.json
│
├── 📦 Backend
│   └── packages/backend/
│       ├── README.md
│       ├── .eslintrc.json
│       ├── tsconfig.json
│       ├── package.json
│       ├── nest-cli.json
│       ├── prisma.config.ts
│       ├── Dockerfile
│       ├── prisma/
│       │   └── schema.prisma
│       ├── src/
│       │   ├── main.ts
│       │   ├── app.module.ts
│       │   └── modules/
│       │       ├── auth/
│       │       ├── feedback/
│       │       ├── products/
│       │       ├── categories/
│       │       ├── analytics/
│       │       └── shared/
│       └── test/
│
├── 🎨 Frontend
│   └── packages/frontend/
│       ├── README.md
│       ├── .eslintrc.json
│       ├── tsconfig.json
│       ├── next.config.ts
│       ├── tailwind.config.ts
│       ├── package.json
│       ├── Dockerfile
│       └── src/
│           ├── app/
│           ├── components/
│           ├── lib/
│           ├── types/
│           └── public/
│
├── 🔧 Scripts
│   ├── dev.sh                         # Script desenvolvimento
│   ├── install-in-all.sh             # Instalação
│   ├── fix-git.sh                    # Correções Git
│   └── scripts/
│       └── git-flow-helpers.sh
│
└── 📋 Root Config
    ├── package.json
    └── yarn.lock
```

---

## 🔗 Links Úteis

### Referências Oficiais

- [NestJS Docs](https://docs.nestjs.com)
- [Next.js Docs](https://nextjs.org/docs)
- [Prisma Docs](https://www.prisma.io/docs)
- [TypeScript Docs](https://www.typescriptlang.org/docs)
- [PostgreSQL Docs](https://www.postgresql.org/docs)
- [Git Flow](https://nvie.com/posts/a-successful-git-branching-model)

### Ferramentas Utilizadas

- **Package Manager**: [Yarn](https://yarnpkg.com)
- **Monorepo**: [Turborepo](https://turbo.build)
- **Backend**: [NestJS](https://nestjs.com)
- **Frontend**: [Next.js](https://nextjs.org)
- **Database ORM**: [Prisma](https://prisma.io)
- **Database**: [PostgreSQL](https://postgresql.org)
- **Authentication**: [JWT + Passport](https://passportjs.org)
- **Testing**: [Jest](https://jestjs.io)
- **Linting**: [ESLint](https://eslint.org)
- **Formatting**: [Prettier](https://prettier.io)
- **Git Hooks**: [Husky](https://husky.js.org)

---

## 💡 Tips & Tricks

### Rápido Help

```bash
# Verificar status do projeto
./dev.sh status

# Iniciar desenvolvimento
./dev.sh dev

# Rodar testes
./dev.sh test

# Checar linting
./dev.sh lint

# Ver database Prisma Studio
./dev.sh prisma-studio

# Limpar node_modules
./dev.sh clean
```

### Debugging

```bash
# Backend logs
docker-compose logs -f backend

# Frontend logs
docker-compose logs -f frontend

# Database logs
docker-compose logs -f postgres

# Todos os logs
docker-compose logs -f
```

### Performance

```bash
# Verificar Node modules size
du -sh node_modules

# Analisar bundle frontend
npm run analyze -- packages/frontend
```

---

## 🤝 Contribuindo

### Before Opening a PR

- [ ] Ler [CODE_STANDARDS.md](CODE_STANDARDS.md)
- [ ] Seguir [GIT_FLOW.md](GIT_FLOW.md)
- [ ] Rodar testes: `yarn test`
- [ ] Checar linting: `yarn lint`
- [ ] Verificar tipos: `yarn tsc --noEmit`
- [ ] Ler [SECURITY.md](../SECURITY.md) se modificar autenticação

### PR Template

```markdown
## Descrição

Descrever mudanças...

## Tipo

- [ ] Feature
- [ ] Bugfix
- [ ] Refactor
- [ ] Documentation

## Checklist

- [ ] Código testado
- [ ] Testes adicionados
- [ ] Documentação atualizada
- [ ] Sem console.log
- [ ] Seguindo CODE_STANDARDS
```

---

## ❓ FAQ

**P: Como adicionar uma nova variável de ambiente?**
A: Ver [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md)

**P: Como implementar teste?**
A: Ver [TESTING.md](TESTING.md)

**P: Como fazer deploy?**
A: Ver `.github/workflows/` e [DOCKER.md](DOCKER.md)

**P: Como implementar feature nova?**
A: Ver [GIT_FLOW.md](GIT_FLOW.md) e [CODE_STANDARDS.md](CODE_STANDARDS.md)

**P: Problema de autenticação?**
A: Ver [AUTH.md](AUTH.md) e [SECURITY.md](../SECURITY.md)

**P: Erro no Docker?**
A: Ver [DOCKER.md](DOCKER.md#-troubleshooting)

---

## 📞 Suporte

Para dúvidas:

1. Procure na documentação relevante
2. Verifique issues do repositório
3. Consulte referências oficiais
4. Abra uma issue descritiva

---

**Última atualização**: 2024
**Versão**: 1.0.0
**Status**: ✅ Complete
