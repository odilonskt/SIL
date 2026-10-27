## ADDED Requirements

### Requirement: Actions presas por SHA e atualizadas pelo Dependabot
Todo `uses:` de um workflow em `.github/workflows/` que aponta para uma action de repositório externo (`owner/repo@ref`)
SHALL referenciar o SHA completo (40 caracteres hexadecimais) de um commit, com a versão legível em comentário na mesma
linha. O repositório SHALL ter `.github/dependabot.yml` com o ecossistema `github-actions` para propor as
atualizações. Referências locais (`./...`) ficam fora da regra.

#### Scenario: nenhuma action usa tag móvel
- **WHEN** se executa `grep -rhE "^\s*-?\s*uses:" .github/workflows | grep -vE "uses:\s+(\./|[^@ ]+@[0-9a-f]{40}\b)"`
- **THEN** a saída é vazia

#### Scenario: versão legível junto do SHA
- **WHEN** se executa `grep -rhE "uses:\s+[^@ ]+@[0-9a-f]{40}" .github/workflows | grep -vcE "#\s*v?[0-9]"`
- **THEN** o resultado é `0`

#### Scenario: Dependabot acompanha as actions
- **WHEN** se lê `.github/dependabot.yml`
- **THEN** existe uma entrada com `package-ecosystem: "github-actions"`, `directory: "/"` e um `schedule.interval`
  definido

#### Scenario: workflow novo de outra change também cumpre a regra
- **WHEN** um workflow é adicionado em `.github/workflows/` (por exemplo `secret-scan.yml`)
- **THEN** o comando do primeiro cenário continua com saída vazia

### Requirement: Permissões mínimas do token por job
Todo workflow SHALL declarar `permissions:` no nível do arquivo com `contents: read` como teto. Um job que precisa de
mais SHALL declarar as permissões extras no próprio job, e somente as que usa. O job `build-backend` de
`backend-deploy.yml` SHALL manter `packages: write` e continuar rodando só em `push`.

#### Scenario: todo workflow tem teto de permissões
- **WHEN** se executa `grep -L "^permissions:" .github/workflows/*.yml`
- **THEN** a saída é vazia

#### Scenario: o comentário no PR declara o que precisa
- **WHEN** se lê o job `comment-on-pr` de `.github/workflows/pr-validation.yml`
- **THEN** ele declara `permissions` com `pull-requests: write` e nenhuma outra escrita

#### Scenario: escrita de pacote não vaza para PR
- **WHEN** se lê o job `build-backend` de `.github/workflows/backend-deploy.yml`
- **THEN** ele declara `packages: write` e mantém `if: github.event_name == 'push'`

#### Scenario: escritas amplas só onde há justificativa
- **WHEN** se executa `grep -rnE "(contents|pull-requests|issues|packages|id-token): write" .github/workflows`
- **THEN** as ocorrências estão apenas no job `build-backend` (`packages: write`), no `comment-on-pr`
  (`pull-requests: write`) e nos jobs `publish` e `report-failure` de `ai-task.yml`

### Requirement: Job da IA sem token de escrita e sem scripts do repositório
Em `.github/workflows/ai-task.yml`, o job que recebe `ANTHROPIC_API_KEY` SHALL ter apenas `contents: read` e
`issues: read`, e SHALL NOT executar `yarn install` nem comandos que rodem scripts definidos no repositório
(`yarn test`, `yarn build`, `yarn type-check`).

#### Scenario: o job com a chave não escreve
- **WHEN** se lê o bloco `permissions` do job que usa `secrets.ANTHROPIC_API_KEY`
- **THEN** ele contém somente `contents: read` e `issues: read` (e `id-token: write` apenas se o `design.md` registrar a
  necessidade comprovada e houver comentário no arquivo justificando)

#### Scenario: nenhum script do repositório roda com a chave
- **WHEN** se executa `grep -nE "yarn (install|test|build|type-check)|npm |npx " .github/workflows/ai-task.yml` e se
  consideram só as linhas dentro do job que usa a chave
- **THEN** não há ocorrência (inclusive em `allowedTools`)

### Requirement: Hooks do git desativados nos jobs de IA e de publicação
Os jobs `ai-task` e `publish` de `ai-task.yml` SHALL desativar hooks do git por variáveis de ambiente do job
(`GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_0=core.hooksPath`, `GIT_CONFIG_VALUE_0=/dev/null`), e a IA SHALL NOT poder editar
`.git/` (negação de `Edit` e `Write` em `.git/**`).

#### Scenario: hooks desativados no job da IA
- **WHEN** se lê o bloco `env` do job que usa a chave
- **THEN** `GIT_CONFIG_KEY_0` é `core.hooksPath` e `GIT_CONFIG_VALUE_0` é `/dev/null`, e `claude_args` nega
  `Edit(.git/**)` e `Write(.git/**)`

#### Scenario: hook plantado não executa (teste manual em PR descartável)
- **WHEN** num run de teste a IA (ou o teste) grava `.git/hooks/pre-commit` e `.husky/pre-commit` que escrevem um
  arquivo marcador e depois faz `git commit`
- **THEN** o arquivo marcador não existe e o commit é criado

### Requirement: Publicação em job separado, sem a chave da IA e a partir de checkout limpo
A publicação da branch e a abertura do PR SHALL ocorrer num job `publish` distinto, com `needs` no job da IA, sem
`secrets.ANTHROPIC_API_KEY` e sem executar scripts do repositório. O job da IA SHALL entregar o resultado como
artefato (patch e texto do PR). O `publish` SHALL partir de checkout limpo de `main`, recusar o patch que altere
`.github/`, `.husky/`, `.claude/settings*.json` ou `.gitignore` e só então publicar a branch `ai/issue-<n>-<run>`.

#### Scenario: a chave não existe no job de publicação
- **WHEN** se executa `awk` ou leitura do job `publish` em `.github/workflows/ai-task.yml`
- **THEN** o job declara `needs:` do job da IA e não contém `ANTHROPIC_API_KEY` nem `claude-code-action`

#### Scenario: patch que mexe em workflow é recusado
- **WHEN** o artefato do job da IA altera `.github/workflows/qualquer.yml` (teste em PR descartável)
- **THEN** o job `publish` falha antes de qualquer `git push`, nenhum branch `ai/...` é criado e a issue recebe um
  comentário com o motivo

#### Scenario: publicação só com sucesso da IA
- **WHEN** o job da IA termina com falha ou é cancelado
- **THEN** o job `publish` não executa e nenhum branch nem PR é criado

#### Scenario: falha é informada sem conteúdo gerado pela IA
- **WHEN** o job da IA falha
- **THEN** o job `report-failure` comenta na issue uma mensagem fixa com o link do run, com `issues: write` e sem
  `contents: write`, sem ler arquivos produzidos pela IA

#### Scenario: o fluxo feliz continua funcionando
- **WHEN** a IA conclui com sucesso uma issue com o label `ai-task`
- **THEN** o job `publish` abre o PR para `main` com `Closes #<n>` e comenta o link do PR na issue

### Requirement: Relatório do Lighthouse sem armazenamento público
O step do `treosh/lighthouse-ci-action` em `.github/workflows/frontend.yml` SHALL NOT usar `temporaryPublicStorage` e
SHALL manter `uploadArtifacts: true`.

#### Scenario: sem armazenamento público temporário
- **WHEN** se executa `grep -rn "temporaryPublicStorage" .github/workflows`
- **THEN** a saída é vazia e `grep -n "uploadArtifacts: true" .github/workflows/frontend.yml` encontra o step

### Requirement: Garantias atuais preservadas
A mudança SHALL NOT introduzir `pull_request_target`, SHALL NOT interpolar `github.event.*` (nem `github.head_ref`) em
blocos `run:` ou em `script:` e SHALL manter `persist-credentials: false` no checkout de `ai-task.yml`.

#### Scenario: sem gatilho perigoso
- **WHEN** se executa `grep -rn "pull_request_target" .github/workflows`
- **THEN** a saída é vazia

#### Scenario: sem interpolação de evento em shell
- **WHEN** se inspecionam os blocos `run:` e `script:` de todos os workflows em busca de `${{ github.event.` ou
  `${{ github.head_ref`
- **THEN** não há ocorrência (valores de evento entram só por `env:`)

#### Scenario: checkout sem credencial persistida
- **WHEN** se lê o step `actions/checkout` de `.github/workflows/ai-task.yml`
- **THEN** ele declara `persist-credentials: false`
