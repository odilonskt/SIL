## ADDED Requirements

### Requirement: O repositório SHALL declarar donos de código nos caminhos sensíveis
O arquivo `.github/CODEOWNERS` SHALL existir, SHALL ter uma regra padrão (`*`) e regras explícitas para os caminhos
sensíveis (`/.github/`, `/.claude/`, `/openspec/`, `/docker-compose.yml`, `/docker-compose.prod.yml`, `/nginx.conf`,
`/packages/*/Dockerfile`, `/packages/backend/prisma/`, `/packages/backend/src/modules/auth/`, `/scripts/` e
`/SECURITY.md`), todas apontando para o dono do repositório. Cada padrão SHALL casar ao menos um arquivo rastreado.

#### Scenario: Arquivo presente e com padrões válidos
- **WHEN** o desenvolvedor roda `bash scripts/check-repo-protections.sh`
- **THEN** o script confirma que `.github/CODEOWNERS` existe, que cada padrão não curinga casa pelo menos um arquivo de `git ls-files`, e termina com código 0

#### Scenario: GitHub aceita o arquivo
- **WHEN** o arquivo já está na `main` e o dono roda `gh api repos/odilonskt/projeto-feedback-prod/codeowners/errors --jq '.errors | length'`
- **THEN** o número impresso é `0`

### Requirement: O Dependabot SHALL cobrir github-actions, npm e docker
O arquivo `.github/dependabot.yml` SHALL ter `version: 2` e entradas `updates` para `github-actions` (diretório `/`),
`npm` e `docker` (diretórios `/packages/backend` e `/packages/frontend`, onde estão os Dockerfiles), todas com
`schedule.interval` semanal, `groups` e `open-pull-requests-limit`. Cada `directory` SHALL existir no repositório. As
entradas já criadas por `harden-github-actions` e `fix-dependency-vulnerabilities` SHALL ser preservadas, não duplicadas.

#### Scenario: Ecossistemas presentes sem duplicata
- **WHEN** o desenvolvedor roda `python3 -c "import yaml;u=yaml.safe_load(open('.github/dependabot.yml'))['updates'];print(sorted({x['package-ecosystem'] for x in u}))"`
- **THEN** a saída é `['docker', 'github-actions', 'npm']` e nenhum par (ecossistema, diretório) aparece duas vezes

#### Scenario: Diretórios existem
- **WHEN** o desenvolvedor roda `bash scripts/check-repo-protections.sh`
- **THEN** cada `directory` do `dependabot.yml` existe no disco e o script termina com código 0

### Requirement: A documentação de proteção de branch SHALL refletir a realidade
`.github/BRANCH_PROTECTION.md` SHALL declarar o estado atual verificado (sem proteção na `main`, o motivo e a data da
verificação), SHALL listar apenas comandos e endpoints que existem, SHALL citar como checks obrigatórios apenas nomes
de **job** que os workflows emitem, SHALL avisar sobre checks com filtro de `paths`, e SHALL NOT afirmar como vigente
nenhuma regra que não esteja aplicada.

#### Scenario: Sem comandos inexistentes
- **WHEN** o desenvolvedor roda `grep -n -E "gh repo rule|repos/\{owner\}/\{repo\}/rules|branch-protection\.yml|Require deployment" .github/BRANCH_PROTECTION.md`
- **THEN** a saída é vazia

#### Scenario: Checks citados existem
- **WHEN** o desenvolvedor roda `bash scripts/check-repo-protections.sh`
- **THEN** todo nome listado na seção de checks obrigatórios de `BRANCH_PROTECTION.md` coincide com um `name:` de job em `.github/workflows/*.yml`, e o script termina com código 0

#### Scenario: Estado atual declarado
- **WHEN** o desenvolvedor lê o topo de `.github/BRANCH_PROTECTION.md`
- **THEN** há a seção "Estado atual" com a data, o resultado de `gh api repos/odilonskt/projeto-feedback-prod/branches/main/protection` e a frase de que as regras abaixo não estão aplicadas, ou a data de aplicação se o dono já as tiver ligado

### Requirement: A ativação da proteção SHALL ser decisão e ação do dono
Nenhum agente SHALL alterar configurações do repositório no GitHub (proteção de branch, rulesets, secret scanning, push
protection, plano). A decisão sobre o caminho (Pro/organização, repositório público, ou compensações) SHALL ficar
registrada em `design.md`. Quando o dono ativar a proteção, a `main` SHALL passar a exigir pull request, os checks
documentados e SHALL proibir force-push e exclusão.

#### Scenario: Agente não altera configuração
- **WHEN** a change é aplicada pelo agente `devops`
- **THEN** nenhuma task marcada como AGENTE usa `gh api` com método `PUT`, `POST`, `PATCH` ou `DELETE` em `repos/odilonskt/projeto-feedback-prod/branches`, `rulesets` ou `code-security`

#### Scenario: Proteção ativa depois da ação humana
- **WHEN** o dono ativa a proteção e roda `gh api repos/odilonskt/projeto-feedback-prod/branches/main/protection --jq '{pr:.required_pull_request_reviews!=null, force:.allow_force_pushes.enabled, del:.allow_deletions.enabled, checks:.required_status_checks.contexts}'`
- **THEN** a resposta é 200 com `pr` verdadeiro, `force` e `del` falsos, e `checks` só com nomes de job existentes e que rodam em todo PR para `main`

#### Scenario: Secret scanning decidido
- **WHEN** o dono conclui a decisão sobre secret scanning e push protection
- **THEN** `design.md` registra a escolha com a data, e, se ativado, `gh api repos/odilonskt/projeto-feedback-prod/secret-scanning/alerts` responde 200 em vez de 404
