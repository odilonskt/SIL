## ADDED Requirements

### Requirement: Lint, formatação e type-check bloqueiam o CI
Os workflows de CI SHALL falhar quando lint, checagem de formatação ou type-check do backend ou do frontend falharem.
Nenhum desses steps SHALL usar `|| true`, `|| echo`, fallback para outro comando ou `continue-on-error`. O type-check
SHALL ser `yarn type-check` (script que existe nos dois pacotes). O backend SHALL ter o script `format:check`.

#### Scenario: Nenhum mascaramento nos steps de qualidade
- **WHEN** o desenvolvedor roda `grep -nE "\|\| (true|echo|npm)" .github/workflows/backend.yml .github/workflows/frontend.yml`
- **THEN** não há linha que mascare lint, `format:check` ou type-check

#### Scenario: Violação de lint derruba o job
- **WHEN** um PR introduz um erro de ESLint em `packages/backend/src`
- **THEN** o job `Lint Backend` falha e o PR fica bloqueado

#### Scenario: Violação de tipo derruba o job
- **WHEN** um PR introduz um erro de tipo em `packages/frontend`
- **THEN** o job `Type Check Frontend` falha

#### Scenario: Script de formatação do backend existe
- **WHEN** o desenvolvedor roda `yarn --cwd packages/backend format:check`
- **THEN** o prettier checa `src/**/*.ts` e `test/**/*.ts` sem escrever arquivos e o comando existe (não retorna "command not found")

#### Scenario: Jobs obrigatórios mantêm o nome
- **WHEN** o desenvolvedor lê os `name:` dos jobs em `backend.yml` e `frontend.yml`
- **THEN** continuam existindo `Lint Backend`, `Type Check Backend`, `Lint Frontend` e `Type Check Frontend`, os checks citados em `.github/BRANCH_PROTECTION.md`

### Requirement: Nenhum step de CI reescreve arquivos
Os workflows SHALL usar apenas comandos de checagem: `yarn --cwd packages/backend lint:check` para o backend e `yarn
--cwd packages/frontend lint` para o frontend (que já é só de checagem). Nenhum workflow SHALL executar o script `lint`
do backend (que usa `--fix`), `lint:fix`, `format` ou `npx eslint`.

#### Scenario: Lint do backend é só de checagem em todos os workflows
- **WHEN** o desenvolvedor roda `grep -rnE -B3 "yarn lint$|yarn --cwd packages/backend lint$|npx eslint|lint:fix|yarn format$" .github/workflows`
- **THEN** toda ocorrência restante de `yarn lint` tem `working-directory: packages/frontend` nas linhas anteriores, não há `npx eslint`, `lint:fix` nem `format`, e `backend.yml`, `backend-deploy.yml`, `continuous-tests.yml` e `pr-validation.yml` usam `lint:check` no backend

#### Scenario: Working tree limpa após o CI
- **WHEN** os steps de lint e formatação terminam num runner
- **THEN** `git status --porcelain` está vazio (nada foi reescrito)

### Requirement: Installs de CI são reproduzíveis
Todo step de instalação de dependências nos workflows SHALL usar `yarn install --frozen-lockfile`, e nenhum workflow SHALL
usar `bun install` ou `oven-sh/setup-bun`.

#### Scenario: Nenhum install solto
- **WHEN** o desenvolvedor roda `grep -rn "yarn install" .github/workflows | grep -v -- "--frozen-lockfile"`
- **THEN** a saída é vazia

#### Scenario: Sem bun
- **WHEN** o desenvolvedor roda `grep -rniE "bun install|setup-bun" .github/workflows`
- **THEN** a saída é vazia

#### Scenario: Lockfile desatualizado falha o CI
- **WHEN** um PR altera um `package.json` sem atualizar o `yarn.lock`
- **THEN** o step de instalação falha em vez de resolver versões novas

### Requirement: Actions e artefatos sem peso morto
O CI SHALL usar `codecov/codecov-action` em versão suportada (v5, não v3) e SHALL NOT publicar artefatos que nenhum job
consome.

#### Scenario: Codecov atualizado
- **WHEN** o desenvolvedor roda `grep -rn "codecov/codecov-action" .github/workflows`
- **THEN** todas as ocorrências usam `@v5`

#### Scenario: Artefato órfão removido
- **WHEN** o desenvolvedor roda `grep -n "upload-artifact\|frontend-build" .github/workflows/frontend.yml`
- **THEN** a saída é vazia, e o job `lighthouse` continua construindo o próprio build
