# Tasks

Executor: `devops`. Rodar Node a partir do Windows (ver `CLAUDE.md`); verificar lint só com `lint:check` (nunca `yarn
lint` no backend, ele reescreve arquivos). Workflows não são executáveis localmente: a verificação é por `grep` mais o
CI do PR.

## 1. Linha de base (antes de ligar as portas)

- [ ] 1.1 Em `packages/backend/package.json`, adicionar `"format:check": "prettier --check \"src/**/*.ts\" \"test/**/*.ts\""` ao lado de `format`. Verificar com `yarn --cwd packages/backend format:check`: o script existe; anotar se há arquivos fora do padrão
- [ ] 1.2 Medir a linha de base: `yarn --cwd packages/backend lint:check`, `yarn --cwd packages/backend type-check`, `yarn --cwd packages/frontend lint`, `yarn --cwd packages/frontend type-check`, `yarn --cwd packages/frontend format:check`. Verificar que cada comando sai com 0; se algum falhar, listar as violações no PR e corrigir em commit separado (para formatação, `yarn --cwd packages/backend format` só nesse commit, nunca misturado com a mudança de workflow)

## 2. Portas reais de qualidade

- [ ] 2.1 `backend.yml` (jobs `lint-backend` e `type-check`) e `frontend.yml` (`lint-frontend` e `type-check`): remover `|| true` do lint e do `format:check`; trocar o backend para `yarn lint:check`; type-check vira só `yarn type-check` (sem `|| npm run ... || echo`). Verificar com `grep -nE "\|\| (true|echo|npm)" .github/workflows/backend.yml .github/workflows/frontend.yml` mostrando apenas `yarn test:cov || true` (fora de escopo)
- [ ] 2.2 `backend-deploy.yml`: step "Run linter" usa `yarn lint:check`. Verificar com `grep -n "lint" .github/workflows/backend-deploy.yml` mostrando `lint:check`
- [ ] 2.3 `pr-validation.yml`: step de lint usa `yarn --cwd packages/backend lint:check` (remover `working-directory` e `npx eslint`). Verificar com `grep -n "eslint\|lint" .github/workflows/pr-validation.yml`
- [ ] 2.4 `continuous-tests.yml`: no job `lint-all`, backend com `yarn lint:check`, remover `continue-on-error` de lint e `format:check`; no job `type-check`, usar `yarn type-check` nos dois pacotes sem `continue-on-error`. Verificar com `grep -n "continue-on-error" .github/workflows/continuous-tests.yml` restando só os steps de testes e de cobertura
- [ ] 2.5 Confirmar que os `name:` dos jobs `Lint Backend`, `Type Check Backend`, `Lint Frontend`, `Type Check Frontend` não mudaram. Verificar com `grep -n "name: .*\(Lint\|Type Check\)" .github/workflows/backend.yml .github/workflows/frontend.yml`

## 3. Installs reproduzíveis

- [ ] 3.1 Em `backend.yml` (3), `frontend.yml` (5), `mcp.yml` (1) e `continuous-tests.yml` (4), trocar `yarn install` por `yarn install --frozen-lockfile`. Verificar com `grep -rn "yarn install" .github/workflows | grep -v -- "--frozen-lockfile"` vazio
- [ ] 3.2 `continuous-tests.yml`: remover o step `oven-sh/setup-bun` e trocar `bun install` por `setup-node` (`node-version: '22'`, `cache: 'yarn'`) mais `yarn install --frozen-lockfile`. Verificar com `grep -rniE "bun install|setup-bun" .github/workflows` vazio

## 4. Actions e artefatos

- [ ] 4.1 `codecov/codecov-action@v3` → `@v5` em `backend.yml` e `continuous-tests.yml`, mantendo `fail_ci_if_error: false`. Se a v5 exigir `CODECOV_TOKEN`, registrar como segredo a configurar pelo mantenedor (não inventar valor). Verificar com `grep -rn "codecov/codecov-action" .github/workflows` só com `@v5`
- [ ] 4.2 `frontend.yml`: remover o step `upload-artifact` (`frontend-build`) do job `build-frontend`. Verificar com `grep -n "upload-artifact\|frontend-build" .github/workflows/frontend.yml` vazio

## 5. Validação e documentação

- [ ] 5.1 Validar a sintaxe dos YAMLs alterados. Verificar com `python3 -c "import sys,yaml;[yaml.safe_load(open(f)) for f in sys.argv[1:]]" .github/workflows/*.yml` sem erro (ou `actionlint`, se instalado)
- [ ] 5.2 Abrir o PR e conferir os checks. Verificar com `gh pr checks <n>`: `Lint Backend`, `Type Check Backend`, `Lint Frontend` e `Type Check Frontend` executam e passam; num PR descartável com um erro de lint proposital, o job correspondente falha
- [ ] 5.3 `docs/WORKFLOW.md`: remover da seção "Lacunas conhecidas" os itens resolvidos e ajustar a linha "lint e `format:check` não bloqueiam". Verificar com `grep -n "não bloqueiam\|npx eslint\|bun install" docs/WORKFLOW.md` vazio

## Workflow follow-up

`qa` não se aplica (infraestrutura); `verifier` confere 1.2 e 5.2 de forma independente; `devops` abre issues para os
itens fora de escopo (testes com `continue-on-error`, `test:cov || true`, workflows duplicados, `comment-on-pr`);
arquivar a change só após revisão (`openspec archive`).
