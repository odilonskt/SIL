## 1. Job `branch-flow` (devops)

- [x] 1.1 Escrever script de simulação com os 7 pares head/base da spec (feat->main falha, hotfix->main passa, release->main passa, feat->develop passa, release->develop passa, develop->main falha, wip->develop falha). Verificar com `bash <script-de-simulação>` (sai 0 quando todos os pares dão o resultado esperado).
- [x] 1.2 Adicionar o job `branch-flow` (name "Fluxo de branches", só `pull_request`, sem checkout, `HEAD_REF`/`BASE_REF` via `env:`) em `.github/workflows/pr-validation.yml`. Verificar com `grep -nE 'github\.(head_ref|base_ref)' .github/workflows/pr-validation.yml` (só em `env:`) e a simulação 1.1.

## 2. Gatilhos de `pr-validation.yml` (devops)

- [x] 2.1 `push` em `main` e `develop`; manter `pull_request` para os dois; sem `release/**`/`hotfix/**`. Verificar com `sed -n '1,20p' .github/workflows/pr-validation.yml`.

## 3. `backend.yml` e `frontend.yml` (devops)

- [x] 3.1 `push` em `main` e `develop`, remover `feature/**`. Verificar com `grep -n 'feature/\*\*' .github/workflows/backend.yml .github/workflows/frontend.yml` (vazio).

## 4. `backend-deploy.yml` (devops)

- [x] 4.1 `push` só em `main` + tags `v*`; PR para `main`/`develop`; remover `staging`. Verificar com `git grep -n staging .github/workflows` (vazio).
- [x] 4.2 `build-backend` com `if` push e (`refs/heads/main` ou tag `v*`); `latest` com `enable=${{ github.ref == 'refs/heads/main' }}`. Verificar com `grep -n "is_default_branch" .github/workflows/backend-deploy.yml` (vazio) e `grep -n "refs/heads/main" .github/workflows/backend-deploy.yml`.

## 5. `codeql.yml` (devops)

- [x] 5.1 `push` em `main` e `develop`. Verificar com `sed -n '1,14p' .github/workflows/codeql.yml`.

## 6. `ai-task.yml` (devops)

- [x] 6.1 Trocar `--base main` por `--base develop`. Verificar com `grep -n "gh pr create" .github/workflows/ai-task.yml`.

## 7. `dependabot.yml` (devops)

- [x] 7.1 `target-branch: develop` nos ecossistemas `github-actions` e `npm`. Verificar com `grep -c "target-branch: develop" .github/dependabot.yml` (2).

## 8. `.github/BRANCH_PROTECTION.md` (devops)

- [x] 8.1 Regras para `develop`, check obrigatório "Fluxo de branches", nota de que `main` só aceita `release/*`/`hotfix/*`. Verificar com `grep -c "Fluxo de branches" .github/BRANCH_PROTECTION.md` (>0) e `grep -c develop .github/BRANCH_PROTECTION.md` (>0).

## 9. Docs e change superada (devops)

- [x] 9.1 Conferir em `docs/GIT_FLOW.md` os prefixos `feat/`/`fix/`/`ci/` e a regra de PR (ajustar só se divergir do job). Verificar com `grep -nE 'feat/|fix/|ci/' docs/GIT_FLOW.md`.
- [x] 9.2 Adicionar nota "Superseded por adopt-gitflow-ci" no topo de `openspec/changes/align-branching-with-main/proposal.md` (única edição permitida fora desta change; não apagar nem marcar tarefas). Verificar com `head -3 openspec/changes/align-branching-with-main/proposal.md`.
- [x] 9.3 Validação geral dos workflows. Verificar com `actionlint .github/workflows/*.yml` (se instalado) ou `python -c "import yaml,glob;[yaml.safe_load(open(f,encoding='utf-8')) for f in glob.glob('.github/workflows/*.yml')+['.github/dependabot.yml']]"`.

## 10. Passos manuais do mantenedor (pré-requisitos, não são do agente)

- [ ] 10.1 Criar `develop`. Verificar com `git ls-remote --heads origin develop`.
- [ ] 10.2 Decidir o branch padrão do GitHub (recomendado `main`). Verificar com `gh repo view --json defaultBranchRef`.
- [ ] 10.3 Só depois de `develop` existir, ativar as proteções de `main` e `develop` exigindo "Fluxo de branches". Verificar com `gh api repos/{owner}/{repo}/branches/develop/protection`.
- [ ] 10.4 PR descartável `feat/test-flow` -> `main` falha em "Fluxo de branches" e -> `develop` passa; fechar depois. Verificar com `gh pr checks <numero>`.
