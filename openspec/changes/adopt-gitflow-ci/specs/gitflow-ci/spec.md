## ADDED Requirements

### Requirement: Validação do fluxo de branches em PRs
O workflow `pr-validation.yml` SHALL ter um job `branch-flow` com nome "Fluxo de branches", executado só em
`pull_request`, que aprova ou reprova o par head/base: base `main` aceita apenas head `release/*` ou `hotfix/*`; base
`develop` aceita head com prefixo `feat`, `feature`, `fix`, `bugfix`, `chore`, `docs`, `ci`, `refactor`, `test`, `perf`,
`build`, `style`, `ai`, `release` ou `hotfix`; outras bases SHALL ser ignoradas.

#### Scenario: feature direto para main falha
- **Dado** um PR com head `feat/x` e base `main`
- **Quando** o job `branch-flow` roda
- **Entao** o job termina com falha

#### Scenario: hotfix para main passa
- **Dado** um PR com head `hotfix/x` e base `main`
- **Quando** o job roda
- **Entao** o job passa

#### Scenario: release para main passa
- **Dado** um PR com head `release/1.2` e base `main`
- **Quando** o job roda
- **Entao** o job passa

#### Scenario: feature para develop passa
- **Dado** um PR com head `feat/x` e base `develop`
- **Quando** o job roda
- **Entao** o job passa

#### Scenario: back-merge de release para develop passa
- **Dado** um PR com head `release/1.2` e base `develop`
- **Quando** o job roda
- **Entao** o job passa

#### Scenario: develop para main falha
- **Dado** um PR com head `develop` e base `main`
- **Quando** o job roda
- **Entao** o job termina com falha

#### Scenario: prefixo desconhecido para develop falha
- **Dado** um PR com head `wip/x` e base `develop`
- **Quando** o job roda
- **Entao** o job termina com falha

#### Scenario: base fora de main/develop é ignorada
- **Dado** um PR com base `release/1.2`
- **Quando** o job roda
- **Entao** o job passa sem validar o head

#### Scenario: head e base só entram por env
- **Quando** o desenvolvedor roda `grep -nE 'github\.(head_ref|base_ref)' .github/workflows/pr-validation.yml`
- **Entao** toda ocorrência está em um bloco `env:` e nenhuma dentro de `run:`; o job não tem `actions/checkout`

### Requirement: Gatilhos de push e PR coerentes com Git Flow
`pr-validation.yml`, `backend.yml`, `frontend.yml` e `codeql.yml` SHALL disparar em `push` para `main` e `develop` e em
`pull_request` para `main` e `develop`. Nenhum workflow SHALL disparar em `push` para `release/**`, `hotfix/**` ou
`feature/**`.

#### Scenario: push em main e develop é verificado
- **Quando** o desenvolvedor lê o bloco `on.push.branches` de cada um dos quatro workflows
- **Entao** ele contém exatamente `main` e `develop`

#### Scenario: sem push em branches de trabalho
- **Quando** o desenvolvedor roda `grep -nE 'feature/\*\*|release/\*\*|hotfix/\*\*' .github/workflows/*.yml`
- **Entao** a saída é vazia

### Requirement: Imagem do backend publicada só de main e tags
`backend-deploy.yml` SHALL disparar em `push` apenas para `main` e tags `v*`, SHALL disparar em `pull_request` para
`main` e `develop` apenas para testar, SHALL NOT referenciar `staging`, e o job `build-backend` SHALL publicar imagem só
quando o evento é push e a ref é `refs/heads/main` ou tag `v*`. A tag `latest` SHALL depender de
`github.ref == 'refs/heads/main'`, não de `is_default_branch`.

#### Scenario: push em develop não publica imagem
- **Dado** um push em `develop` que altera `packages/backend/**`
- **Quando** os gatilhos de `backend-deploy.yml` são avaliados
- **Entao** o workflow não dispara e nenhuma imagem é publicada

#### Scenario: PR para develop só testa
- **Dado** um PR para `develop`
- **Quando** `backend-deploy.yml` roda
- **Entao** o job `build-backend` é pulado

#### Scenario: push em main publica main e latest
- **Dado** um push em `main`
- **Quando** `build-backend` roda
- **Entao** a imagem recebe a tag `main` e a tag `latest`

#### Scenario: latest não depende do branch padrão
- **Quando** o desenvolvedor roda `grep -n "is_default_branch" .github/workflows/backend-deploy.yml`
- **Entao** a saída é vazia, e `grep -n "refs/heads/main" .github/workflows/backend-deploy.yml` mostra o `enable=` de `latest`

#### Scenario: staging removido
- **Quando** o desenvolvedor roda `git grep -n "staging" .github/workflows`
- **Entao** a saída é vazia

### Requirement: Automações apontam para develop
`ai-task.yml` SHALL abrir PRs com `--base develop` e `dependabot.yml` SHALL definir `target-branch: develop` nos
ecossistemas `github-actions` e `npm`.

#### Scenario: ai-task abre PR para develop
- **Quando** o desenvolvedor roda `grep -n "gh pr create" .github/workflows/ai-task.yml`
- **Entao** a linha contém `--base develop` e não `--base main`

#### Scenario: dependabot mira develop
- **Quando** o desenvolvedor roda `grep -c "target-branch: develop" .github/dependabot.yml`
- **Entao** a saída é `2`

### Requirement: Proteção de branches documentada
`.github/BRANCH_PROTECTION.md` SHALL documentar regras para `main` e `develop`, SHALL listar "Fluxo de branches" entre os
checks obrigatórios e SHALL informar que `main` só aceita PR de `release/*` e `hotfix/*`.

#### Scenario: documento cobre develop e o check
- **Quando** o desenvolvedor roda `grep -c "develop" .github/BRANCH_PROTECTION.md` e `grep -c "Fluxo de branches" .github/BRANCH_PROTECTION.md`
- **Entao** ambos retornam valor maior que zero

#### Scenario: regra de origem de main
- **Quando** o desenvolvedor lê a seção de `main` em `.github/BRANCH_PROTECTION.md`
- **Entao** ela afirma que só PRs de `release/*` e `hotfix/*` são aceitos

### Requirement: Change antiga marcada como superada
`openspec/changes/align-branching-with-main/proposal.md` SHALL começar com uma nota "Superseded por adopt-gitflow-ci",
e a change SHALL NOT ser apagada nem ter tarefas marcadas.

#### Scenario: nota presente e tarefas intactas
- **Quando** o desenvolvedor roda `head -3 openspec/changes/align-branching-with-main/proposal.md` e `grep -c "\[x\]" openspec/changes/align-branching-with-main/tasks.md`
- **Entao** a primeira mostra "Superseded por adopt-gitflow-ci" e a segunda retorna `0`
