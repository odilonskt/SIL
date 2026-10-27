# Tasks

Executor: `devops`. Mudança só de gatilhos (`on:`) e texto; não tocar nos steps dos workflows (isso é da change
`enforce-ci-quality-gates`). Confirmar antes: `git ls-remote --heads origin develop staging` continua sem retorno.

## 1. Gatilhos dos workflows

- [ ] 1.1 `backend.yml`, `frontend.yml` e `mcp.yml`: `on.push.branches: [main]`, `on.pull_request.branches: [main]`; remover `develop`, `feature/**` e, nos dois primeiros, `turbo.json` dos `paths` (manter os demais `paths`). Verificar com `grep -nE "develop|feature/\*\*|turbo.json" .github/workflows/backend.yml .github/workflows/frontend.yml .github/workflows/mcp.yml` vazio
- [ ] 1.2 `backend-deploy.yml`: `push` e `pull_request` só em `main` (remover `staging` e `develop`); não alterar jobs, `paths` nem tags da imagem. Verificar com `grep -nE "develop|staging" .github/workflows/backend-deploy.yml` vazio
- [ ] 1.3 Conferir que o YAML continua válido e os gatilhos estão como esperado. Verificar com `python3 -c "import sys,yaml;[print(f, yaml.safe_load(open(f))[True]) for f in sys.argv[1:]]" .github/workflows/backend.yml .github/workflows/frontend.yml .github/workflows/mcp.yml .github/workflows/backend-deploy.yml` (PyYAML lê a chave `on` como `True`) mostrando só `main`

## 2. Documentação

- [ ] 2.1 Reescrever `docs/GIT_FLOW.md` como fluxo de tronco único: diagrama com `main` e branches curtas, tabela de prefixos (`feature/*`, `bugfix/*`, `chore/*`, `docs/*`, `hotfix/*` saem de `main` e voltam por PR para `main`), Conventional Commits (`commitlint.config.js`), release como tag em `main`, nota curta "por que não há `develop`" apontando para o `design.md`. Remover `git flow init` e as receitas de merge duplo. Verificar com `grep -n -i "git flow\|\bdevelop\b" docs/GIT_FLOW.md` vazio (exceto a nota explicativa)
- [ ] 2.2 `docs/WORKFLOW.md`: linhas da etapa 2 (branch a partir de `main`), etapa 7 (PR para `main`), tabela "CI por pacote" (coluna "Roda quando") e receita de hotfix. Verificar com `grep -n -i "develop" docs/WORKFLOW.md` vazio
- [ ] 2.3 `docs/CODE_STANDARDS.md` (linha ~626): "Em cada PR para `main`". Verificar com `grep -n "develop" docs/CODE_STANDARDS.md` vazio
- [ ] 2.4 Conferir links e o índice. Verificar com `grep -n "GIT_FLOW" docs/README.md docs/WORKFLOW.md README.md` mostrando os links intactos e `test -f docs/GIT_FLOW.md`

## 3. Validação

- [ ] 3.1 Abrir o PR e conferir: o PR dispara `backend.yml`/`frontend.yml`/`mcp.yml` conforme os `paths`; depois do merge, `gh run list --branch main --limit 5` mostra execuções disparadas por `push`. Verificar com esses dois comandos
- [ ] 3.2 Confirmar que os checks obrigatórios citados em `.github/BRANCH_PROTECTION.md` continuam sendo emitidos para PRs. Verificar com `gh pr checks <n>` listando `Lint Backend`, `Type Check Backend`, `Lint Frontend` e `Type Check Frontend`

## Workflow follow-up

`verifier` repete 1.3 e 3.1; `devops` abre issue `[devops]` para `scripts/git-flow-helpers.sh` (referencia
`packages/shared` inexistente) e lembra o mantenedor de ativar a proteção de `main` (`.github/BRANCH_PROTECTION.md`);
arquivar a change só após revisão (`openspec archive`).
