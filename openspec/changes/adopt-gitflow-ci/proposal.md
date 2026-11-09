## Why

O repositório só tem `main` no remoto, mas `docs/GIT_FLOW.md`, `docs/WORKFLOW.md` e parte dos workflows já assumem
`develop`. A change aberta `align-branching-with-main` (0/9) resolvia isso descartando `develop`; o mantenedor decidiu o
oposto: adotar Git Flow (`main`, `develop`, `feature/*`, `release/*`, `hotfix/*`). Lacunas verificadas em `.github/`:

- `pr-validation.yml` (portão único) escuta PR para `main`/`develop`, mas só `push` em `develop`: push em `main` não é
  verificado depois do merge de release/hotfix.
- `backend-deploy.yml` dispara em push de `main`, `staging` e `develop`, e o job `build-backend` roda em qualquer push
  (`if: github.event_name == 'push'`); a tag `latest` usa `{{is_default_branch}}`, que muda de dono se o branch padrão
  virar `develop`.
- `backend.yml` e `frontend.yml` rodam em push `feature/**` (duplica o gatilho de PR; o repo usa `feat/`, `fix/`, `ci/`).
- Nada impede um PR de `feat/x` direto para `main`.
- `ai-task.yml` abre PR com `--base main` (linha 101); `dependabot.yml` não tem `target-branch`.

## What Changes

- Novo job `branch-flow` ("Fluxo de branches") em `pr-validation.yml` que valida o par head/base do PR.
- Gatilhos: `push` em `main` e `develop` em `pr-validation.yml`, `backend.yml`, `frontend.yml`, `codeql.yml`; sem push em
  `release/**`/`hotfix/**` nem `feature/**`.
- `backend-deploy.yml`: push só em `main` e tags `v*`; PR para `main`/`develop` só testa; remove `staging`; imagem só de
  `main`/`v*`; `latest` atrelada a `refs/heads/main`.
- `ai-task.yml`: `--base develop`. `dependabot.yml`: `target-branch: develop` nos dois ecossistemas.
- `.github/BRANCH_PROTECTION.md`: regras para `develop`, check obrigatório "Fluxo de branches", `main` só aceita
  `release/*`/`hotfix/*`.
- `docs/GIT_FLOW.md`: conferir prefixos `feat/`/`fix/`/`ci/` e a regra de PR. Nota "Superseded" em
  `openspec/changes/align-branching-with-main/proposal.md` (sem apagar nem marcar tarefas).
- Fora de escopo: staging, deploy novo, mudar release/versionamento, `scripts/git-flow-helpers.sh` (issue `[devops]`
  própria), criar `develop` e proteções no GitHub (passos manuais do mantenedor, ver `tasks.md` grupo 10).

## Capabilities

### New Capabilities
- `gitflow-ci`: gatilhos de CI, validação de fluxo de branches, publicação de imagem e automações coerentes com Git Flow.

### Modified Capabilities
<!-- nenhuma (a capability `branching-flow` de align-branching-with-main nunca foi arquivada em openspec/specs) -->

## Impact

- `.github/workflows/{pr-validation,backend,frontend,backend-deploy,codeql,ai-task}.yml`, `.github/dependabot.yml`,
  `.github/BRANCH_PROTECTION.md`, `docs/GIT_FLOW.md` (conferência).
- Sem migração nem env novo. Efeito: enquanto `develop` não existir, o novo check só passa para PR a `main` vindo de
  `release/*`/`hotfix/*`; criar `develop` junto ou antes de ativar a proteção.
- Coordenar ordem de merge com `enforce-ci-quality-gates`, que edita os mesmos arquivos em outros blocos.
