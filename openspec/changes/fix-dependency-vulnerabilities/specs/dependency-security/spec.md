## ADDED Requirements

### Requirement: zod corrigido sem quebrar a validação
Os três pacotes que declaram `zod` (`packages/backend`, `packages/frontend`, `packages/mcp`) SHALL exigir `^4.6.6` ou
superior, e o `yarn.lock` SHALL resolver `zod` para uma única versão `>= 4.6.6`. A validação existente
(`env.schema.ts`, formulários do frontend, `config.ts` e ferramentas do MCP) SHALL manter o comportamento: as mesmas
entradas válidas continuam válidas e as mesmas inválidas continuam rejeitadas.

#### Scenario: faixa corrigida nos manifestos
- **WHEN** se executa `grep -n '"zod"' packages/backend/package.json packages/frontend/package.json packages/mcp/package.json`
- **THEN** os três mostram um intervalo cujo piso é `4.6.6` ou maior

#### Scenario: uma versão resolvida e corrigida
- **WHEN** se executa `yarn why zod` na raiz
- **THEN** a saída lista uma única versão instalada, maior ou igual a `4.6.6`

#### Scenario: o alerta deixa de existir
- **WHEN** se executa `yarn audit --groups dependencies --level high` na raiz
- **THEN** nenhum achado cita `zod`

#### Scenario: variáveis de ambiente continuam validadas
- **WHEN** roda `yarn --cwd packages/backend test env.schema` com o teste `env.schema.spec.ts` (escrito antes da troca) que
  carrega o schema com um conjunto válido e depois com cada variável obrigatória ausente
- **THEN** o conjunto válido passa e cada ausência é rejeitada com o nome da variável na mensagem, antes e depois do
  upgrade

#### Scenario: MCP e frontend continuam passando
- **WHEN** se executa `yarn --cwd packages/mcp test`, `yarn --cwd packages/mcp type-check`, `yarn --cwd packages/frontend test`
  e `yarn --cwd packages/frontend type-check`
- **THEN** todos saem com código 0

### Requirement: Sem vulnerabilidade alta ou crítica em dependências de runtime
O repositório SHALL ficar sem advisory de severidade alta ou crítica nas dependências de runtime, atualizando o pacote
direto afetado (`next`, `multer` via `@nestjs/platform-express`, `body-parser`, `proxy-addr`, `follow-redirects`, `sharp`,
`source-map-js`, `brace-expansion` e demais que a auditoria listar). Um advisory sem correção publicada SHALL constar em
`.github/audit-exceptions.json`, decidido pelo dono, com `id` do advisory, `package`, `reason` e `reviewBy` (data).

#### Scenario: auditoria limpa
- **WHEN** se executa `yarn audit --groups dependencies --level high` na raiz
- **THEN** o comando sai com código 0, ou toda ocorrência restante consta em `.github/audit-exceptions.json` com `id`,
  `package`, `reason` e `reviewBy` ainda no futuro

#### Scenario: instalação reproduzível após as atualizações
- **WHEN** se executa `yarn install --frozen-lockfile` num checkout limpo depois do commit
- **THEN** o comando conclui sem alterar `yarn.lock`

#### Scenario: nada quebra
- **WHEN** se executam `yarn type-check`, `yarn test` e `yarn build` na raiz
- **THEN** os três saem com código 0

### Requirement: Auditoria de dependências bloqueante no CI
O CI SHALL ter um job `audit` que roda `node scripts/audit-gate.mjs` em todo PR para `main` e em agenda semanal. O
script SHALL executar `yarn audit --groups dependencies --level high --json` e SHALL falhar quando houver advisory alto ou
crítico que não conste em `.github/audit-exceptions.json` ou cuja exceção tenha `reviewBy` vencido. O job SHALL usar
`yarn install --frozen-lockfile` antes e SHALL NOT usar `continue-on-error` nem `|| true`.

#### Scenario: o job existe e bloqueia
- **WHEN** se executa `grep -rn "audit-gate\|yarn audit" .github/workflows`
- **THEN** há um job `audit` que chama o script, sem `|| true` e sem `continue-on-error`

#### Scenario: o script decide corretamente (teste de unidade)
- **WHEN** roda `node --test scripts/audit-gate.test.mjs` com saídas de auditoria simuladas: sem achados, um alto sem
  exceção, um alto com exceção válida, um alto com exceção vencida e um moderado
- **THEN** o script sai com 0 para "sem achados", "exceção válida" e "moderado", e sai com 1 para "alto sem exceção" e
  "exceção vencida"

#### Scenario: dependência vulnerável derruba o PR
- **WHEN** num PR descartável se adiciona uma dependência de runtime com advisory alto conhecido
- **THEN** o job `audit` falha e o PR não pode ser mergeado

#### Scenario: agenda semanal
- **WHEN** se lê o bloco `on:` do workflow do job `audit`
- **THEN** ele tem `schedule` com `cron` semanal e `pull_request` para `main`

### Requirement: Análise estática CodeQL ou decisão registrada
Se o repositório tiver code scanning disponível, o CI SHALL ter um workflow `codeql.yml` com a linguagem
`javascript-typescript`, executado em PR para `main` e em agenda semanal, com `permissions` mínimas
(`contents: read`, `security-events: write`, `actions: read`). Se não estiver disponível no plano do repositório privado,
o `design.md` SHALL registrar a decisão do dono e o job `audit` continua sendo a única porta.

#### Scenario: workflow CodeQL presente
- **WHEN** code scanning está disponível e se lê `.github/workflows/codeql.yml`
- **THEN** ele usa `github/codeql-action/init` e `analyze` presos por SHA, `languages: javascript-typescript` e as
  `permissions` acima, e a aba Security > Code scanning mostra um run concluído

#### Scenario: indisponibilidade registrada
- **WHEN** code scanning não está disponível
- **THEN** `design.md` contém a seção "Decisão CodeQL" com a data, a conclusão do dono e a alternativa adotada, e não
  existe `codeql.yml` quebrado

### Requirement: Atualizações propostas automaticamente
`.github/dependabot.yml` SHALL conter uma entrada `package-ecosystem: "npm"` cobrindo a raiz e os três pacotes, com
agenda semanal, `groups` para reduzir o ruído e `open-pull-requests-limit` definido.

#### Scenario: entrada npm configurada
- **WHEN** se lê `.github/dependabot.yml`
- **THEN** há uma entrada `npm` com `schedule.interval`, `groups` e `open-pull-requests-limit`, e o arquivo coexiste com a
  entrada `github-actions` se a change `harden-github-actions` já tiver sido aplicada

### Requirement: Backend com ESLint 9 e configuração única
O backend SHALL usar `eslint ^9`, `@typescript-eslint ^8` e `eslint-config-prettier ^10`, alinhados à raiz e ao frontend,
com uma única configuração `packages/backend/eslint.config.mjs` (flat config) que preserve as regras efetivas do
`.eslintrc.js` (inclusive `@nx/enforce-module-boundaries`). Os arquivos `.eslintrc.js` e `.eslintrc.json` SHALL ser
removidos.

#### Scenario: versões alinhadas
- **WHEN** se executa `grep -n '"eslint"\|"@typescript-eslint' package.json packages/backend/package.json packages/frontend/package.json`
- **THEN** o eslint é `^9.x` nos três e `@typescript-eslint` é `^8.x` na raiz e no backend

#### Scenario: configuração única
- **WHEN** se executa `ls packages/backend/.eslintrc* packages/backend/eslint.config.*`
- **THEN** só `eslint.config.mjs` existe

#### Scenario: lint continua limpo e continua apontando violações
- **WHEN** se executa `yarn --cwd packages/backend lint:check` na árvore atual, e depois com um arquivo temporário que
  contém uma variável não usada e uma importação que viola `@nx/enforce-module-boundaries`
- **THEN** o primeiro comando sai com 0 e o segundo falha citando as duas regras

#### Scenario: o script `lint` não é executado em CI
- **WHEN** se executa `grep -rn "yarn lint\b" .github/workflows`
- **THEN** não há ocorrência fora de `lint:check` (herdado de `enforce-ci-quality-gates`)

### Requirement: Sem pacotes descontinuados ou redundantes no frontend
O `packages/frontend/package.json` SHALL NOT declarar `shadcn-ui` nem `react-query` (v3). SHALL continuar declarando
`@tanstack/react-query` e `@types/geoip-country`.

#### Scenario: manifesto limpo
- **WHEN** se executa `grep -nE '"(shadcn-ui|react-query)"' packages/frontend/package.json`
- **THEN** a saída é vazia, e `grep -nE '"(@tanstack/react-query|@types/geoip-country)"' packages/frontend/package.json`
  encontra os dois

#### Scenario: nenhum import quebrado
- **WHEN** se executa `grep -rnE "from ['\"](react-query|shadcn-ui)['\"]" packages/frontend/src` e depois
  `yarn --cwd packages/frontend type-check` e `yarn --cwd packages/frontend build`
- **THEN** o `grep` é vazio e os dois comandos saem com 0

#### Scenario: fluxo de componentes documentado
- **WHEN** se lê `packages/frontend/CLAUDE.md`
- **THEN** há uma linha dizendo como adicionar componente shadcn sem o pacote `shadcn-ui` (por exemplo
  `npx shadcn@latest add <componente>`)
