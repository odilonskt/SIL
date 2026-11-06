## Context

Só `main` existe no remoto. `align-branching-with-main` propunha tronco único; o mantenedor escolheu Git Flow e escopo
só de CI, sem deploy novo.

## Decisions

### Git Flow substitui `align-branching-with-main`
Branches longas: `main` (produção) e `develop` (integração). Curtas: `feature/*` (e `feat/`, `fix/`, `chore/`, `ci/`...),
`release/*`, `hotfix/*`. `align-branching-with-main` fica no disco, sem apagar nem marcar tarefas, com nota
"Superseded por adopt-gitflow-ci" no topo do proposal. Alternativa descartada: tronco único (menos processo, mas o
mantenedor quer a integração em `develop` e `docs/GIT_FLOW.md` já a descreve).

### Escopo só CI: `develop` valida, não publica
Imagem do backend publica apenas de `main` e tags `v*`. `latest` usa `github.ref == 'refs/heads/main'` em vez de
`is_default_branch`, para não depender de qual branch é o padrão no GitHub. Sem staging.

### Job `branch-flow` sem checkout, com `env:`
`github.head_ref` é controlado pelo autor do PR; interpolá-lo em `run:` permite injeção de script. O job só roda em
`pull_request`, não faz checkout e recebe `HEAD_REF`/`BASE_REF` por `env:`, comparando com `case`/regex no shell.
Regras: base `main` exige `^(release|hotfix)/`; base `develop` aceita
`^(feat|feature|fix|bugfix|chore|docs|ci|refactor|test|perf|build|style|ai|release|hotfix)/` (release/hotfix voltam para
`develop` no back-merge); outra base: pula. `develop` -> `main` falha de propósito (release passa por `release/*`).

### Sem push em `release/**`/`hotfix/**`
O gatilho de PR já cobre; push duplicaria a execução.

### Branch padrão do GitHub
Recomendado `main` (CodeQL e `latest`), mas é decisão do mantenedor; a spec não depende dela.

## Risks / Trade-offs

- Antes de `develop` existir, PRs de feature a `main` ficam bloqueados pelo check: ativar a proteção só depois de criar
  `develop`.
- Push em `main`/`develop` reroda o que o PR rodou: custo aceito para verificar o commit de merge real.
- Conflito de merge com `enforce-ci-quality-gates` (mesmos arquivos, outros blocos).

## Migration Plan

Merge do CI; criar `develop` (`git push origin main:develop`); ativar proteções. Reversão: `git revert` do PR e remover
o check obrigatório da proteção.
