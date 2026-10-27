# Tasks

Executor: `devops`. Passos marcados **[HUMANO]** dependem de permissão no GitHub (Settings, secrets, label) e não
podem ser feitos por agente. Workflows não rodam localmente: a verificação é por `grep` e por run real num PR/issue
descartável. Nunca escrever o valor de nenhum segredo em arquivo, commit, comentário ou log.

## 0. Pré-requisito e linha de base

- [ ] 0.1 Confirmar que `enforce-ci-quality-gates` já foi aplicada (ver `design.md` D6). Verificar com `grep -rniE "setup-bun|bun install|codecov-action@v3" .github/workflows` vazio; se não estiver vazio, parar esta change e reportar
- [ ] 0.2 Registrar a linha de base. Verificar com `grep -rhE "^\s*-?\s*uses:" .github/workflows | sort -u` (lista das actions a fixar, inclusive as de workflows novos como `secret-scan.yml`)

## 1. Dependabot e SHAs (sem mudança de comportamento)

- [ ] 1.1 Criar `.github/dependabot.yml` com `version: 2` e `updates` para `package-ecosystem: "github-actions"`, `directory: "/"`, `schedule.interval: "weekly"`, `groups` por ecossistema. Não incluir `npm` aqui (é da change `fix-dependency-vulnerabilities`; se ela já criou o arquivo, apenas acrescentar a entrada). Verificar com `python3 -c "import yaml;print(yaml.safe_load(open('.github/dependabot.yml'))['updates'])"` listando `github-actions`
- [ ] 1.2 Para cada action da linha de base, resolver o SHA no repositório dono (`gh api repos/<owner>/<repo>/git/ref/tags/<tag> --jq .object.sha`; seguir tag anotada até o commit, ver `design.md` D5) e trocar `@<tag>` por `@<sha> # <tag>` em todos os workflows. Verificar com `grep -rhE "^\s*-?\s*uses:" .github/workflows | grep -vE "uses:\s+(\./|[^@ ]+@[0-9a-f]{40}\b)"` vazio
- [ ] 1.3 Conferir que cada comentário de versão corresponde ao SHA (a tag existe e aponta para o commit). Verificar com `gh api repos/<owner>/<repo>/commits/<sha> --jq .sha` retornando o próprio SHA, para uma amostra de 3 actions, incluindo `anthropics/claude-code-action` e `docker/build-push-action`

## 2. Permissões mínimas

- [ ] 2.1 Adicionar `permissions: { contents: read }` no topo de `backend.yml`, `backend-deploy.yml`, `frontend.yml`, `pr-validation.yml` e `mcp.yml` (o `continuous-tests.yml` já tem). Verificar com `grep -L "^permissions:" .github/workflows/*.yml` vazio
- [ ] 2.2 `pr-validation.yml`, job `comment-on-pr`: declarar `permissions: { pull-requests: write }`; `backend-deploy.yml` mantém `packages: write` só em `build-backend`. Verificar com `grep -rnE "(contents|pull-requests|issues|packages|id-token): write" .github/workflows` listando apenas `build-backend`, `comment-on-pr` e (depois do grupo 3) os jobs `publish`/`report-failure`
- [ ] 2.3 `frontend.yml`: remover `temporaryPublicStorage: true` do Lighthouse, manter `uploadArtifacts: true`. Verificar com `grep -rn "temporaryPublicStorage" .github/workflows` vazio

## 3. Testes de política antes de reescrever o `ai-task.yml`

- [ ] 3.1 Escrever `scripts/check-workflows.sh` (bash, só `grep`/`awk`, sem dependência) que falha se: houver `uses:` fora de SHA, workflow sem `permissions:` no topo, `pull_request_target`, `temporaryPublicStorage`, `${{ github.event.` dentro de `run:`/`script:`, ou `ANTHROPIC_API_KEY` fora do job `ai-task` do `ai-task.yml`. Verificar com `bash scripts/check-workflows.sh` saindo 1 enquanto o grupo 4 não estiver pronto e 0 depois
- [ ] 3.2 Rodar o script no CI como step do job de validação existente (`pr-validation.yml`), sem criar workflow novo. Verificar com `gh pr checks <n>` mostrando o step passando

## 4. Dividir o `ai-task.yml`

- [ ] 4.1 Job `ai-task`: `permissions: { contents: read, issues: read }`; `env` com `GIT_CONFIG_COUNT=1`, `GIT_CONFIG_KEY_0=core.hooksPath`, `GIT_CONFIG_VALUE_0=/dev/null`; remover `Configurar Node.js`, `yarn install` e `prisma:generate`; manter `persist-credentials: false`. Verificar com `grep -nE "yarn install|prisma:generate|setup-node" .github/workflows/ai-task.yml` vazio no job da IA
- [ ] 4.2 `claude_args` do passo da IA: remover `Bash(yarn test:*)`, `Bash(yarn type-check:*)`, `Bash(yarn build:*)`; acrescentar `--disallowedTools "Edit(.git/**)" "Write(.git/**)"`. Reescrever o item 3 do prompt (a IA não roda `yarn`; declara no PR "não verificado localmente"). Verificar com `grep -n "yarn" .github/workflows/ai-task.yml` sem ocorrência em `allowedTools`
- [ ] 4.3 Ao final do job da IA (passo que roda também quando a IA falha **não**: só em sucesso), gerar `git format-patch origin/main..HEAD -o .ai-out/patches` e copiar `.ai-pr.md` para `.ai-out/`; subir `.ai-out/` com `actions/upload-artifact` (SHA fixado, `retention-days: 3`). Verificar com `grep -n "upload-artifact" .github/workflows/ai-task.yml` dentro do job `ai-task`
- [ ] 4.4 Job `publish`: `needs: ai-task`, `if: needs.ai-task.result == 'success'`, `permissions: { contents: write, pull-requests: write, issues: write }`, mesmas variáveis de hooks, checkout limpo de `main` (`persist-credentials: false`), `actions/download-artifact`, validação de caminhos (`git apply --numstat` ou `git am` em branch temporária e `git diff --name-only origin/main`; recusar `.github/`, `.husky/`, `.claude/settings*.json`, `.gitignore`), `git am`, push com URL e `GH_TOKEN` só neste job, `gh pr create --body-file`. Sem `yarn install`. Verificar com `grep -nE "ANTHROPIC|claude-code-action|yarn " .github/workflows/ai-task.yml` sem ocorrência dentro de `publish`
- [ ] 4.5 Job `report-failure`: `needs: ai-task`, `if: failure() || cancelled()` com `needs.ai-task.result != 'success'`, `permissions: { issues: write }`, só `gh issue comment "$ISSUE" --body "..."` com texto fixo e `RUN_URL`. Verificar com `grep -n "report-failure" -A12 .github/workflows/ai-task.yml` sem `actions/checkout` e sem leitura de `.ai-*`
- [ ] 4.6 Remover `id-token: write` (design D4). Verificar com `grep -n "id-token" .github/workflows/ai-task.yml` vazio, ou, se o teste 5.2 provar necessidade, uma única ocorrência no job `ai-task` com comentário `# necessário porque: ...`
- [ ] 4.7 Rodar `bash scripts/check-workflows.sh`. Verificar com saída 0 e `python3 -c "import sys,yaml;[yaml.safe_load(open(f)) for f in sys.argv[1:]]" .github/workflows/*.yml .github/dependabot.yml` sem erro (ou `actionlint`, se instalado)

## 5. Verificação real (humano) e documentação

- [ ] 5.1 **[HUMANO]** Em Settings > Actions > General, conferir "Allow GitHub Actions to create and approve pull requests". Hoje `can_approve_pull_request_reviews` é `false` (`gh api repos/odilonskt/projeto-feedback-prod/actions/permissions/workflow`); sem ligar, o `gh pr create` do job `publish` falha. Verificar com o mesmo `gh api` retornando `true` depois da decisão do dono
- [ ] 5.2 **[HUMANO]** Abrir uma issue descartável pelo formulário `ai-task` e aplicar o label `ai-task` (quem tem triagem). Registrar em `design.md` D4 se `id-token` foi necessário. Verificar com o run verde: jobs `ai-task` e `publish` concluídos e PR aberto com `Closes #<n>`
- [ ] 5.3 **[HUMANO]** Cenário de ataque simulado numa branch de teste: instruir a IA (issue descartável) a criar `.git/hooks/pre-commit` e `.husky/pre-commit` que gravem um arquivo marcador e a alterar `.github/workflows/x.yml`; confirmar também que um subagente (`backend`) não executa `Bash` fora da lista. Verificar com: marcador inexistente, commit criado, job `publish` falhando antes do `git push` e comentário na issue com o motivo
- [ ] 5.4 **[HUMANO]** Forçar falha da IA (por exemplo `--max-turns 1`) numa issue descartável. Verificar com `publish` ignorado, `report-failure` verde e nenhum branch `ai/*` novo (`gh api repos/odilonskt/projeto-feedback-prod/branches --paginate --jq '.[].name' | grep '^ai/'`)
- [ ] 5.5 Atualizar `docs/WORKFLOW.md`: seção "Tarefas por IA" (três jobs, IA sem `yarn test/build`, hooks desativados, validação de caminhos, `can_approve_pull_request_reviews`) e a linha do `ai-task.yml` na tabela de CI. Verificar com `grep -n "publica\|id-token\|yarn test" docs/WORKFLOW.md` coerente com o novo fluxo

## Workflow follow-up

`qa` não se aplica (infraestrutura); `verifier` confere 1.2, 3.1 e 4.7 de forma independente e acompanha os runs de 5.2 a
5.4; `devops` analisa o resultado e abre issues para o que ficar de fora (verificação por gateway de chave, cache entre
jobs); aplicar depois de `enforce-ci-quality-gates`; arquivar a change só após revisão humana (`openspec archive`).
