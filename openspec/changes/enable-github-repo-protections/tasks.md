# Tasks

Legenda: **[HUMANO]** só o dono executa (plano, configurações do GitHub); **[AGENTE]** o agente `devops` executa, apenas
em arquivos do repositório. O agente nunca chama `gh api` com `PUT`, `POST`, `PATCH` ou `DELETE` em proteção, rulesets ou
code security. Nenhum segredo em arquivo, comando ou log.

## 1. Teste primeiro (AGENTE devops)

- [ ] 1.1 Escrever `scripts/check-repo-protections.sh` (shell + `python3`) que confere: `.github/CODEOWNERS` existe e cada padrão não curinga casa algo em `git ls-files`; `.github/dependabot.yml` tem os três ecossistemas, sem par (ecossistema, diretório) repetido e com diretórios existentes; cada check listado em `BRANCH_PROTECTION.md` coincide com um `name:` de job em `.github/workflows/*.yml`. Verificar com `bash scripts/check-repo-protections.sh` falhando antes do grupo 2 e saindo 0 no fim

## 2. Arquivos do repositório (AGENTE devops)

- [ ] 2.1 Criar `.github/CODEOWNERS` com `* @odilonskt` e regras explícitas para `/.github/`, `/.claude/`, `/openspec/`, `/docker-compose.yml`, `/docker-compose.prod.yml`, `/nginx.conf`, `/packages/*/Dockerfile`, `/packages/backend/prisma/`, `/packages/backend/src/modules/auth/`, `/scripts/` e `/SECURITY.md`. Verificar com `bash scripts/check-repo-protections.sh` e `grep -c "@odilonskt" .github/CODEOWNERS` maior que 10
- [ ] 2.2 Criar ou estender `.github/dependabot.yml` (`version: 2`): se já existir (criado por `harden-github-actions` ou `fix-dependency-vulnerabilities`), apenas acrescentar o que faltar; garantir `github-actions` (`/`), `npm` (raiz) e `docker` (`/packages/backend` e `/packages/frontend`), todos `weekly`, com `groups` e `open-pull-requests-limit`. Verificar com `python3 -c "import yaml;u=yaml.safe_load(open('.github/dependabot.yml'))['updates'];print(sorted({x['package-ecosystem'] for x in u}))"` imprimindo `['docker', 'github-actions', 'npm']`
- [ ] 2.3 Reescrever `.github/BRANCH_PROTECTION.md`: seção "Estado atual" (data, os 403/404 observados, "regras abaixo NÃO aplicadas"); remover `gh repo rule create`, o endpoint `repos/{owner}/{repo}/rules`, o `branch-protection.yml` e "Require deployment"; manter o passo a passo pela interface (Settings > Branches ou Rulesets) e por `gh api` com endpoints reais; checks por nome de job; aviso sobre `paths`; verificação com `gh api repos/odilonskt/projeto-feedback-prod/branches/main/protection`; "Políticas importantes" reescrita como metas. Verificar com `grep -n -E "gh repo rule|repos/\{owner\}/\{repo\}/rules|branch-protection\.yml|Require deployment" .github/BRANCH_PROTECTION.md` vazio e `bash scripts/check-repo-protections.sh` saindo 0
- [ ] 2.4 Conferir que o índice de docs cita o arquivo (a change `trim-and-index-docs` pode já ter feito). Verificar com `grep -n "BRANCH_PROTECTION" docs/README.md`

## 3. Decisões e ações no GitHub (HUMANO)

- [ ] 3.1 [HUMANO] Ler a limitação do plano em `design.md`, escolher o caminho (A Pro/organização, B repositório público, C compensações) e registrar escolha e data no "Registro das decisões do dono". Se for B, só depois de concluir `rotate-leaked-env-secrets` (rotação e decisão do histórico). Verificar com o registro preenchido
- [ ] 3.2 [HUMANO, se A] Ativar o plano e criar a proteção de `main` (ou ruleset) com o conjunto mínimo do `design.md`: PR obrigatório, checks que rodam em todo PR, sem force-push e sem exclusão. Fazer isso depois de `enforce-ci-quality-gates`. Verificar com `gh api repos/odilonskt/projeto-feedback-prod/branches/main/protection --jq '{pr:.required_pull_request_reviews!=null, force:.allow_force_pushes.enabled, del:.allow_deletions.enabled, checks:.required_status_checks.contexts}'` retornando 200 com `pr` verdadeiro e `force`/`del` falsos
- [ ] 3.3 [HUMANO] Em Settings > Code security, decidir sobre secret scanning e push protection (se o plano oferecer em repositório privado) e registrar. Verificar com `gh api repos/odilonskt/projeto-feedback-prod/secret-scanning/alerts` respondendo 200 (ligado) ou o motivo da recusa registrado em `design.md`
- [ ] 3.4 [HUMANO] Depois do merge na `main`, validar o `CODEOWNERS` no GitHub e, se ativar a revisão de code owner (só com segundo mantenedor), ligá-la na proteção. Verificar com `gh api repos/odilonskt/projeto-feedback-prod/codeowners/errors --jq '.errors | length'` imprimindo `0`
- [ ] 3.5 [HUMANO] Atualizar a seção "Estado atual" de `BRANCH_PROTECTION.md` com a data de aplicação e o resultado real. Verificar com a seção coerente com a saída da 3.2

## 4. Fechamento (AGENTE devops)

- [ ] 4.1 Rodar o script de verificação e confirmar que nenhuma task de agente mudou configuração do GitHub. Verificar com `bash scripts/check-repo-protections.sh` saindo 0 e `git diff --stat` listando só arquivos de `.github/`, `scripts/` e `docs/`

## Workflow follow-up

`qa` repete 2.2 e 2.3; `devops` registra a análise do que sobrou (job agregador `ci-ok` para exigir os checks com filtro de
`paths`, `docker-compose` no Dependabot, CodeQL em `fix-dependency-vulnerabilities`); arquivar a change só depois que o
dono preencher o registro de decisões e revisar (`openspec archive`).
