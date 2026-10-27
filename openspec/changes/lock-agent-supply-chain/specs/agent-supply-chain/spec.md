## ADDED Requirements

### Requirement: Toda skill versionada tem origem e hash no manifesto
O arquivo `skills-manifest.json` SHALL conter uma entrada para cada diretório de `.claude/skills/`, com `origin` não vazio
e `sha256` do conteúdo do diretório (algoritmo documentado em `docs/WORKFLOW.md`: hash dos arquivos ordenados por caminho
POSIX, com quebras de linha normalizadas para LF). O `skills-lock.json` da CLI SHALL permanecer válido e sem alteração de
formato.

#### Scenario: cobertura completa
- **WHEN** se executa `node scripts/verify-skills.mjs`
- **THEN** o comando sai com 0 e imprime uma linha por skill (10 hoje: `agent-flow`, `nestjs-seguranca-solid`,
  `openspec-apply-change`, `openspec-archive-change`, `openspec-explore`, `openspec-propose`, `openspec-sync-specs`,
  `openspec-update-change`, `playwright-cli`, `vercel-react-best-practices`)

#### Scenario: skill nova sem registro é recusada
- **WHEN** se cria `.claude/skills/teste/SKILL.md` sem entrada no manifesto e se executa `node scripts/verify-skills.mjs`
- **THEN** o comando sai com 1 citando `teste` como "fora do manifesto"

#### Scenario: arquivo alterado muda o hash
- **WHEN** se altera uma linha de `.claude/skills/agent-flow/SKILL.md` sem atualizar o manifesto
- **THEN** o verificador sai com 1 citando `agent-flow` e o hash esperado e o encontrado

#### Scenario: entrada órfã é recusada
- **WHEN** o manifesto cita uma skill cuja pasta não existe
- **THEN** o verificador sai com 1 citando a entrada órfã

#### Scenario: origem registrada para todas
- **WHEN** se executa `node -e "const m=require('./skills-manifest.json');console.log(Object.values(m.skills).filter(s=>!s.origin).length)"`
- **THEN** a saída é `0`

### Requirement: Scripts dentro de skills são revisados, declarados e não executáveis no Git
Todo arquivo sob `scripts/` de uma skill SHALL estar declarado na entrada da skill no manifesto com `sha256`,
`reviewedAt` (data) e `capabilities` (texto curto: o que lê, escreve e acessa). Arquivos de skill SHALL ter modo `100644` no
Git. A documentação SHALL instruir a invocar scripts com `bash <caminho>`.

#### Scenario: script não declarado é recusado
- **WHEN** se adiciona `.claude/skills/nestjs-seguranca-solid/scripts/novo.sh` sem declará-lo e se executa o verificador
- **THEN** o verificador sai com 1 citando `novo.sh` como "script sem revisão registrada"

#### Scenario: varredura.sh declarado como somente leitura
- **WHEN** se lê a entrada `nestjs-seguranca-solid` do manifesto
- **THEN** `scripts/varredura.sh` consta com `sha256`, `reviewedAt` e `capabilities` descrevendo leitura local por
  `grep`/`find`, sem rede e sem escrita

#### Scenario: nenhum arquivo de skill executável no Git
- **WHEN** se executa `git ls-files -s .claude/skills .claude/agents | awk '$1!="100644"'`
- **THEN** a saída é vazia, e o verificador falha se algum arquivo de skill tiver modo `100755`

### Requirement: Integridade das skills verificada em todo PR
O CI SHALL executar `node scripts/verify-skills.mjs` em todo PR para `main` num workflow `skills-integrity.yml`, com
`permissions: contents: read`, sem `yarn install` e sem `continue-on-error`. O verificador SHALL ter teste de unidade
(`node --test`) que cobre os cenários de falha acima.

#### Scenario: teste do verificador
- **WHEN** se executa `node --test scripts/verify-skills.test.mjs`
- **THEN** os testes de cobertura completa, skill fora do manifesto, entrada órfã, hash divergente, script não declarado e
  modo executável passam

#### Scenario: o job existe e bloqueia
- **WHEN** se lê `.github/workflows/skills-integrity.yml`
- **THEN** há `on: pull_request` para `main`, `permissions: contents: read`, um step `node scripts/verify-skills.mjs`, e
  nenhum `continue-on-error` nem `|| true`

#### Scenario: normalização de quebra de linha
- **WHEN** o teste calcula o hash de um arquivo com CRLF e do mesmo arquivo com LF
- **THEN** os dois hashes são iguais

### Requirement: Mudanças em instruções do agente exigem o dono
O repositório SHALL ter `.github/CODEOWNERS` atribuindo ao dono os caminhos `.claude/`, `skills-lock.json`,
`skills-manifest.json`, `scripts/verify-skills.mjs`, `scripts/verify-skills.test.mjs`, `.github/workflows/`,
`.github/CODEOWNERS` e `.husky/`.

#### Scenario: caminhos cobertos
- **WHEN** se executa `grep -cE "^(/\.claude/|/skills-lock\.json|/skills-manifest\.json|/scripts/verify-skills|/\.github/workflows/|/\.github/CODEOWNERS|/\.husky/)" .github/CODEOWNERS`
- **THEN** o resultado é `7` ou mais (uma linha por caminho; `/scripts/verify-skills*` cobre o verificador e o teste)

#### Scenario: sintaxe válida
- **WHEN** se executa `gh api repos/odilonskt/projeto-feedback-prod/codeowners/errors --jq '.errors|length'`
- **THEN** o resultado é `0`

### Requirement: A IA de CI não altera as instruções que carrega
No `ai-task.yml`, o passo da IA SHALL negar `Edit` e `Write` em `.claude/**`, `skills-lock.json` e `skills-manifest.json`, e
o job `publish` SHALL recusar o patch que altere esses caminhos. A lista `--allowedTools` SHALL NOT incluir `Bash(bash:*)`,
`WebFetch` nem `WebSearch`, e cada ferramenta habilitada SHALL constar numa tabela de justificativa em `docs/WORKFLOW.md`.

#### Scenario: negações presentes
- **WHEN** se executa `grep -n "disallowedTools" .github/workflows/ai-task.yml`
- **THEN** a lista contém `Edit(.claude/**)`, `Write(.claude/**)`, `Edit(skills-lock.json)`, `Write(skills-lock.json)`,
  `Edit(skills-manifest.json)` e `Write(skills-manifest.json)` (junto das negações de `.git/**` de `harden-github-actions`)

#### Scenario: patch que toca `.claude/` é recusado na publicação
- **WHEN** o artefato do job da IA altera `.claude/agents/backend.md` (teste em issue descartável)
- **THEN** o job `publish` falha antes de qualquer `git push`, nenhum branch `ai/...` é criado e a issue recebe um comentário
  com o motivo

#### Scenario: nenhuma ferramenta nova
- **WHEN** se executa `grep -oE "allowedTools \"[^\"]*\"" .github/workflows/ai-task.yml | grep -cE "Bash\(bash|WebFetch|WebSearch"`
- **THEN** o resultado é `0`

#### Scenario: toda ferramenta habilitada está justificada
- **WHEN** se compara a lista de `--allowedTools` do `ai-task.yml` com a tabela "Ferramentas da IA de CI" de
  `docs/WORKFLOW.md`
- **THEN** cada entrada da lista tem uma linha na tabela com o motivo, e `Skill` e `Task` constam com a justificativa de que o
  prompt usa `openspec-propose`, `agent-flow` e subagentes

#### Scenario: o fluxo da IA continua funcionando
- **WHEN** numa issue descartável com o label `ai-task` a IA escreve uma change em `openspec/changes/` e altera código de
  um pacote
- **THEN** o PR é aberto normalmente e a IA invoca `openspec-propose` e `agent-flow` sem erro de permissão
