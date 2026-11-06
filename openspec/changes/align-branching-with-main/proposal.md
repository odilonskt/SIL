> **Superseded por adopt-gitflow-ci**: o mantenedor adotou Git Flow (`main` + `develop`); esta change (tronco único)
> não será executada nem apagada. Ver `openspec/changes/adopt-gitflow-ci/`.

## Why

O repositório só tem a branch `main` (mais branches de trabalho): `git ls-remote --heads origin develop staging` não
retorna nada, e todos os PRs vão para `main` (`ai-task.yml` abre com `--base main`, `pr-validation.yml` só escuta
`main`, o histórico é uma sequência de merges de PRs para `main`). Mesmo assim, o resto do projeto descreve e espera um
Git Flow com `develop`:

- `backend-deploy.yml` dispara em push e PR para `main`, `staging` e `develop`.
- `backend.yml`, `frontend.yml` e `mcp.yml` (este último existe no checkout, ainda não versionado) disparam em push para
  `develop`/`feature/**` e em PR para `main`/`develop`. Consequência real: **push em `main` não roda o CI do frontend nem
  o do backend** (só o `backend-deploy.yml`, que filtra por `packages/backend/**`), e branches como `chore/*`, `fix/*`
  ou `docs/*` só são cobertas pelo gatilho de PR.
- `backend.yml` e `frontend.yml` filtram por `turbo.json`, arquivo que não existe (o monorepo usa Nx).
- `docs/GIT_FLOW.md` (429 linhas, 30 menções a `develop`) ensina `git flow init` com `develop`, `release/*` e merges
  duplos; `docs/WORKFLOW.md` manda abrir branch "a partir de `develop`" e PR "para `develop`" (linhas 41, 48, 71, 127);
  `docs/CODE_STANDARDS.md` (linha 626) cita "PR para `develop` ou `main`".

Quem sente: quem segue a documentação cria um fluxo que não existe, e os workflows têm gatilhos mortos enquanto deixam
`main` sem verificação pós-merge.

## What Changes

- Adotar `main` como tronco único (decisão e alternativa descartada em `design.md`).
- Workflows: gatilhos de `backend.yml`, `frontend.yml`, `mcp.yml` e `backend-deploy.yml` passam a `push` em `main` e
  `pull_request` para `main`, sem `develop`, `staging` nem o push em `feature/**` (o gatilho de PR já cobre qualquer
  branch de trabalho). Remover o filtro `turbo.json` dos `paths`.
- Docs: reescrever `docs/GIT_FLOW.md` como fluxo de tronco único (branch curta a partir de `main`, PR para `main`,
  Conventional Commits, tag de release a partir de `main`, hotfix é só uma branch curta), e ajustar `docs/WORKFLOW.md` e
  `docs/CODE_STANDARDS.md`; o índice em `docs/README.md` mantém o link.
- Fora de escopo: criar proteção de branch no GitHub (ação do mantenedor, ver `.github/BRANCH_PROTECTION.md`), mudar a
  estratégia de release/versionamento, `scripts/git-flow-helpers.sh` (não cita `develop`, mas referencia um
  `packages/shared` inexistente: vira issue `[devops]`), os passos de lint/install dos workflows (change
  `enforce-ci-quality-gates`) e o deploy em si.

## Capabilities

### New Capabilities
- `branching-flow`: gatilhos de CI e documentação coerentes com o fluxo real (tronco único `main`).

### Modified Capabilities
<!-- nenhuma -->

## Impact

- `.github/workflows/backend.yml`, `frontend.yml`, `mcp.yml`, `backend-deploy.yml` (somente blocos `on:`).
- `docs/GIT_FLOW.md`, `docs/WORKFLOW.md`, `docs/CODE_STANDARDS.md`.
- Efeito colateral desejado: CI passa a rodar também em push para `main`. Tags de imagem do deploy
  (`type=ref,event=branch`) deixam de gerar `develop`/`staging`, o que não afeta nada hoje (as branches não existem).
- Sem migração, sem env novo. Coordena com `enforce-ci-quality-gates`, que edita os mesmos arquivos em outros blocos.
