## ADDED Requirements

### Requirement: Cada documento de referência tem no máximo 250 linhas
Cada arquivo `.md` diretamente em `docs/` (fora de `docs/archive/`) SHALL ter no máximo 250 linhas, exceto
`IP_SECURITY_IMPLEMENTATION.md`, que fica fora do limite enquanto a change `remove-dead-auth-example` não for arquivada.

#### Scenario: Contagem de linhas
- **WHEN** se executa `wc -l` em cada `docs/*.md`
- **THEN** nenhum arquivo, exceto `IP_SECURITY_IMPLEMENTATION.md`, passa de 250 linhas

#### Scenario: Arquivo morto intocado
- **WHEN** se executa `git diff --stat origin/chore/organize-monorepo...HEAD -- docs/archive`
- **THEN** a saída é vazia

### Requirement: Cada tema tem um único documento dono
Branch, commit e PR SHALL ser descritos só em `GIT_FLOW.md`; testes só em `TESTING.md`; procedimento de deploy de
produção só em `DEPLOY.md`; configuração de produção só em `PRODUCTION_SETUP.md`; cache e chaves Redis só em
`REDIS_MODELING.md`. Os demais documentos SHALL apontar para o dono por link.

#### Scenario: Comandos de produção
- **WHEN** se procura `prod.sh` em `docs/*.md`
- **THEN** só `DEPLOY.md` aparece (`PRODUCTION_SETUP.md` aponta para ele por link, sem repetir o comando)

#### Scenario: Convenção de commit
- **WHEN** se procura `Conventional Commits` em `docs/*.md`
- **THEN** a convenção é descrita em `GIT_FLOW.md`, e `CODE_STANDARDS.md` e `WORKFLOW.md` só a citam com link

#### Scenario: Configuração do Jest
- **WHEN** se procura `jest.config` em `docs/*.md`
- **THEN** só `TESTING.md` aparece

### Requirement: Os documentos descrevem apenas o que o repositório tem
`TESTING.md`, `PERFORMANCE.md`, `DEPLOY.md` e `CODE_STANDARDS.md` SHALL NOT mandar usar nem instalar ferramentas que não
são dependências do repositório (Vitest, Cypress, Sentry, `yarn@4`) nem afirmar que hooks ou regras estão ativos
quando não estão. Todo comando `yarn <script>` citado SHALL existir no `package.json` correspondente.

#### Scenario: Ferramentas inexistentes
- **WHEN** se procura `vitest`, `cypress`, `yarn@4` e `@sentry` (sem diferenciar maiúsculas) em `TESTING.md`,
  `PERFORMANCE.md`, `DEPLOY.md` e `CODE_STANDARDS.md`
- **THEN** a busca não devolve nenhum resultado

#### Scenario: Husky descrito como é
- **WHEN** se lê a menção a Git Hooks em `CODE_STANDARDS.md`
- **THEN** ela não afirma que os hooks já estão configurados nem ativos, e aponta para `.husky/` e `commitlint.config.js`
  como arquivos existentes

#### Scenario: Scripts citados existem
- **WHEN** se extraem os `yarn <script>` e `yarn --cwd <pacote> <script>` dos cinco guias aparados e se confere cada um
  no `package.json` do pacote (ou da raiz)
- **THEN** todos existem

### Requirement: O nome antigo do produto não aparece
Nenhum `.md` em `docs/` (fora de `archive/`) SHALL conter "Feedback Pro" nem `feedbackpro`. O nome do repositório
`projeto-feedback-prod` SHALL continuar permitido.

#### Scenario: Busca pelo nome antigo
- **WHEN** se procura `feedback ?pro` e `feedbackpro` (sem diferenciar maiúsculas) em `docs/*.md`
- **THEN** a busca não devolve nenhum resultado, e nenhum link para `docs.feedbackpro.local` permanece

### Requirement: Todo link relativo dos documentos resolve e o índice lista cada documento
Todo link relativo em `docs/*.md` SHALL apontar para um arquivo existente. `docs/README.md` SHALL manter uma linha por
documento, incluindo cada `docs/*.md` fora de `archive/` e `.github/BRANCH_PROTECTION.md`, e SHALL NOT conter a nota sobre
links quebrados que deixou de ser verdadeira.

#### Scenario: Links quebrados
- **WHEN** se testa a existência do alvo de cada link relativo de `docs/*.md`
- **THEN** nenhum alvo está ausente (em particular `TROUBLESHOOTING.md` e `./memory/ip-logging-pattern.md`)

#### Scenario: Índice completo
- **WHEN** se compara a lista de `docs/*.md` com os links da tabela de `docs/README.md`
- **THEN** cada documento aparece em exatamente uma linha, `.github/BRANCH_PROTECTION.md` também, e a nota sobre "links
  já quebrados" não existe mais
