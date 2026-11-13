# 🌿 Git Flow - Guia Completo

## 📋 O que é Git Flow?

Git Flow é um modelo de branching que proporciona um framework robusto para gerenciar releases e features em paralelo.

## 🏗️ Estrutura de Branches

```
┌─────────────────────────────────────────────────────────┐
│             MAIN (Production)                           │
│          (Sempre pronta para deploy)                    │
└─────────────────────────────────────────────────────────┘
              ▲                              ▲
              │ (merge com tag)              │ (merge)
              │ (PR com review)              │
┌─────────────────────────────────────────────────────────┐
│          DEVELOP (Staging/Integration)                  │
│    (Sempre com última versão em desenvolvimento)        │
└─────────────────────────────────────────────────────────┘
              ▲                              ▲
              │ (merge)                      │ (merge)
              │ (PR com review)              │
      ┌───────┴────────┐            ┌──────────────┐
      │                │            │              │
┌────────────┐  ┌──────────────┐ ┌──────────┐ ┌──────────┐
│  FEATURE   │  │   BUGFIX     │ │ RELEASE  │ │ HOTFIX   │
│ /nova-func │  │ /corrigir-x  │ │ /v1.0.0  │ │ /crítico │
└────────────┘  └──────────────┘ └──────────┘ └──────────┘
```

## 📍 Branches Padrão

| Branch      | Descrição             | Origem    | Alvo               |
| ----------- | --------------------- | --------- | ------------------ |
| `main`      | Produção              | -         | -                  |
| `develop`   | Desenvolvimento       | -         | -                  |
| `feature/*` | Novas funcionalidades | `develop` | `develop`          |
| `bugfix/*`  | Correção de bugs      | `develop` | `develop`          |
| `release/*` | Preparar release      | `develop` | `main` + `develop` |
| `hotfix/*`  | Correção crítica      | `main`    | `main` + `develop` |

Os prefixos curtos também valem para `develop`: `feat/`, `fix/`, `chore/`, `docs/`, `ci/`, `refactor/`, `test/`,
`perf/`, `build/`, `style/` e `ai/`. O check "Fluxo de branches" reprova PR para `main` que não venha de `release/*` ou
`hotfix/*`, e PR para `develop` com prefixo fora dessa lista.

### Branch → ambiente

| Branch | Ambiente | Como chega lá |
|---|---|---|
| `develop` | Staging/homologação | Automático: todo push em `develop` roda `.github/workflows/staging.yml` (build + validação sempre; deploy via SSH só se o host estiver configurado — ver [STAGING.md](STAGING.md)) |
| `main` / tag `v*` | Produção | Automático após o merge: `.github/workflows/backend-deploy.yml` builda e publica a imagem do backend; o Workers Builds da Cloudflare publica o frontend ([DEPLOY_CLOUDFLARE.md](DEPLOY_CLOUDFLARE.md)) |

Em ambos os casos o deploy automático só publica artefato/atualiza o ambiente; **o merge do PR continua sempre
manual**, feito pelo dono. Nenhum workflow de CI aprova ou mergeia Pull Request.

---

## 🚀 Como Usar

### 1️⃣ Instalar Git Flow

#### macOS (Homebrew)

```bash
brew install git-flow
```

#### Ubuntu/Debian

```bash
sudo apt-get install git-flow
```

#### Windows (Git Bash)

```bash
# Baixe do GitHub: https://github.com/nvie/gitflow/wiki/Installation
# ou use WSL com Linux
```

### 2️⃣ Inicializar Git Flow no Projeto

```bash
git flow init
```

Responder com valores padrão (tecle Enter):

```
Which branch should be used for bringing forth production releases?
    - develop
    - main

Branch name for production releases: [main] ↵
Branch name for "next release" development: [develop] ↵
Feature branches? [feature/] ↵
Bugfix branches? [bugfix/] ↵
Release branches? [release/] ↵
Hotfix branches? [hotfix/] ↵
Support branches? [support/] ↵
Version tag prefix? [v] ↵
```

---

## 🎯 Fluxos de Trabalho

### ✨ Iniciando Feature

```bash
# Criar feature
git flow feature start minha-feature
# Equivalente a:
# git checkout -b feature/minha-feature develop

# Trabalhar na feature
echo "código" > arquivo.ts
git add .
git commit -m "feat: implementar minha feature"

# Publicar feature (push)
git flow feature publish minha-feature
# ou
git push origin feature/minha-feature
```

### 📝 Finalizando Feature

```bash
# Finalizar feature (merge em develop + delete)
git flow feature finish minha-feature
# Equivalente a:
# git checkout develop
# git pull
# git merge --no-ff feature/minha-feature
# git branch -d feature/minha-feature

# Push develop
git push origin develop
```

### 🐛 Corrigindo Bug

```bash
# Criar bugfix
git flow bugfix start corrigir-login

# Trabalhar
echo "fix" > arquivo.ts
git add .
git commit -m "fix: corrigir erro no login"

# Publicar
git flow bugfix publish corrigir-login

# Finalizar
git flow bugfix finish corrigir-login
git push origin develop
```

### 🏷️ Preparando Release

```bash
# Iniciar release
git flow release start 1.0.0

# Atualizar versões
# - package.json
# - CHANGELOG.md
# - etc

git add .
git commit -m "chore: preparar release v1.0.0"

# Publicar release
git flow release publish 1.0.0

# Finalizar release
git flow release finish 1.0.0
# Isso fará:
# - Merge em main com tag v1.0.0
# - Merge de volta em develop
# - Delete de release/1.0.0

# Push tudo
git push origin main develop --tags
```

### 🚨 Hotfix Crítico

```bash
# Iniciar hotfix
git flow hotfix start 1.0.1

# Corrigir
echo "fix crítico" > arquivo.ts
git add .
git commit -m "fix: corrigir bug crítico em produção"

# Publicar
git flow hotfix publish 1.0.1

# Finalizar
git flow hotfix finish 1.0.1
# Isso fará:
# - Merge em main com tag v1.0.1
# - Merge de volta em develop
# - Delete de hotfix/1.0.1

# Push tudo
git push origin main develop --tags
```

---

## 📋 Sem Git Flow CLI (Comandos Manuais)

Se preferir fazer manualmente sem o Git Flow CLI:

### Feature Manual

```bash
# Iniciar
git checkout develop
git pull origin develop
git checkout -b feature/minha-feature

# Trabalhar
git add .
git commit -m "feat: implementar feature"

# Finalizar (merge)
git push origin feature/minha-feature
# Abrir PR: feature/minha-feature → develop
# Após aprovação e merge, delete a branch

# Local cleanup
git checkout develop
git pull origin develop
git branch -d feature/minha-feature
```

---

## 🔗 Integração com GitHub

### Proteção de Branches

Proteger `main` e `develop`:

- Exigir PR
- Exigir reviewers
- Exigir testes passando
- Exigir commits assinados

### Workflow Automático

Nossos GitHub Actions:

- Rodam em push para `develop`: ✅ Testes, Lint, Build
- Rodam em PR para `main`: ✅ Validação completa
- Rodam em PR para `develop`: ✅ Testes e Lint

### Guard local de nome de branch (`pre-push`)

O hook `.husky/pre-push` roda `scripts/check-branch-name.js` e recusa o push de uma branch fora do padrão: `main`,
`develop` ou `<prefixo>/<descrição>` (prefixos em `scripts/check-branch-name.js`). Deleções e tags são ignoradas.
Teste: `node scripts/check-branch-name.test.js`. Em emergência use `git push --no-verify`; o job de CI
"Fluxo de branches" continua validando o nome no PR.

---

## 💾 Convenções de Commit

Usar **Conventional Commits**:

```
<tipo>(<escopo>): <descrição>

<corpo>

<rodapé>
```

### Tipos

```
feat:      Nova funcionalidade (feature/minha-funcao)
fix:       Correção de bug (bugfix/corrigir-erro)
docs:      Documentação
style:     Formatação sem mudança de lógica
refactor:  Refatoração sem mudança de comportamento
perf:      Melhoria de performance
test:      Adicionar ou atualizar testes
chore:     Tarefas de manutenção, build, dependências
ci:        Alterações em CI/CD
build:     Alterações em build system
```

### Exemplos

```bash
# Feature com escopo
git commit -m "feat(auth): implementar autenticação JWT"

# Bugfix
git commit -m "fix(feedback): corrigir validação de email"

# Multiple line commit
git commit -m "feat(dashboard): adicionar gráficos de analytics

- Implementado chart de feedback por período
- Adicionado filtro por categoria
- Melhorado performance de query

Closes #123"
```

---

## 📌 Boas Práticas

### ✅ DO

- ✅ Use branches específicas para cada funcionalidade
- ✅ Faça PRs com descrição clara
- ✅ Aguade review antes de merge
- ✅ Use commits descritivos
- ✅ Delete branches após merge
- ✅ Mantenha `main` sempre estável
- ✅ Use tags para releases
- ✅ Atualize CHANGELOG para cada release

### ❌ DON'T

- ❌ Não faça push direto para `main`
- ❌ Não misture múltiplas features em uma branch
- ❌ Não use rebase em branches compartilhadas
- ❌ Não faça force push para `develop` ou `main`
- ❌ Não esqueça de fazer pull antes de começar
- ❌ Não deixe branches mortas

---

## 🔄 Exemplo Completo do Workflow

```bash
# 1. Sincronizar
git checkout develop
git pull origin develop

# 2. Criar feature
git flow feature start dashboard-estadisticas

# 3. Trabalhar (múltiplos commits)
echo "function" > dashboard.ts
git add .
git commit -m "feat(dashboard): criar componente de gráficos"

echo "style" » dashboard.css
git add .
git commit -m "style(dashboard): adicionar estilos"

# 4. Push para review
git push origin feature/dashboard-estadisticas

# 5. Abrir PR no GitHub
# Título: Dashboard com Estatísticas
# Descrição: Implementa dashboard com gráficos de analytics

# 6. Requer review, testes passam

# 7. Fazer merge via PR (GitHub)
# OU terminar localmente

# 8. Finalizar feature
git flow feature finish dashboard-estadisticas

# 9. Push
git push origin develop

# 10. Delete branch remota
git push origin --delete feature/dashboard-estadisticas
```

---

## 🛠️ Ferramentas Úteis

### Extensões VSCode

```bash
# Git Graph
code --install-extension mhutchie.git-graph

# GitLens
code --install-extension eamodio.gitlens

# Git Flow
code --install-extension oketunji.gitflow
```

### Aliases Git

```bash
# Adicionar ao ~/.gitconfig
[alias]
    gfi = flow init
    gffs = flow feature start
    gffp = flow feature publish
    gfff = flow feature finish

    gfbs = flow bugfix start
    gfbf = flow bugfix finish

    gfrs = flow release start
    gfrf = flow release finish

    gfhs = flow hotfix start
    gfhf = flow hotfix finish
```

---

## 📚 Referências

- [Git Flow Original](https://nvie.com/posts/a-successful-git-branching-model/)
- [Git Flow Cheatsheet](https://danielkummer.github.io/git-flow-cheatsheet/)
- [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)
- [GitHub Flow Alternativo](https://guides.github.com/introduction/flow/)

---

## 📞 Suporte

Para dúvidas sobre Git Flow:

```bash
# Ver ajuda
git flow help

# Ver ajuda específica
git flow feature help
```

---

**Status:** ✅ Git Flow Configurado
**Última atualização:** Fevereiro 25, 2026
