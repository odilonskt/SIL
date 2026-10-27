# Tasks

Executores por grupo: `backend` (grupos 1 a 3 no backend e 5), `frontend` (grupos 2 a 4 no frontend), `devops` (grupo 6).
Passos **[HUMANO]** dependem de decisão ou permissão do dono. Rodar Node a partir do Windows (ver `CLAUDE.md`):
em WSL use `cmd.exe /c "cd /d <caminho Windows> && yarn ..."`. Nunca abrir `yarn.lock` (use `yarn why`); nunca rodar
`yarn lint` no backend (use `lint:check`). Subir um pacote por commit.

## 1. Linha de base e testes antes do código (backend)

- [ ] 1.1 Medir e anotar no PR: `yarn audit --groups dependencies --level high --json` (contagem por pacote e severidade) e `yarn why zod`. Verificar com a lista anotada coincidindo (ou explicando a diferença) com a do `proposal.md`
- [ ] 1.2 Escrever `packages/backend/src/config/env.schema.spec.ts`: um conjunto válido de variáveis passa; cada variável obrigatória ausente é rejeitada citando o nome. Sem valores reais: usar valores fictícios óbvios. Verificar com `yarn --cwd packages/backend test env.schema` passando com o `zod` atual
- [ ] 1.3 Anotar o estado dos testes do MCP e do frontend antes da troca. Verificar com `yarn --cwd packages/mcp test` e `yarn --cwd packages/frontend test` com código 0 (se algum já falha, registrar no PR e não atribuir à change)

## 2. zod (backend, frontend, mcp)

- [ ] 2.1 Subir o piso para `^4.6.6` em `packages/backend/package.json`, `packages/frontend/package.json` e `packages/mcp/package.json`; rodar `yarn install`. Verificar com `yarn why zod` mostrando uma única versão `>= 4.6.6`
- [ ] 2.2 Conferir a validação: `yarn --cwd packages/backend test env.schema`, `yarn --cwd packages/mcp test && yarn --cwd packages/mcp type-check`, `yarn --cwd packages/frontend test && yarn --cwd packages/frontend type-check`. Verificar com todos saindo 0
- [ ] 2.3 Verificar com `yarn audit --groups dependencies --level high` sem achado de `zod`

## 3. Demais advisories altos e críticos

- [ ] 3.1 Para cada pacote da linha de base (`next`, `multer`/`@nestjs/platform-express`, `body-parser`, `proxy-addr`, `follow-redirects`, `sharp`, `source-map-js`, `brace-expansion` e outros que aparecerem), ler a versão corrigida do advisory (`yarn audit` mostra `Patched in`), subir o pacote direto (design D1) e, só se o pai bloquear, `resolutions` pontual com comentário no PR. Um pacote por commit. Verificar com `yarn audit --groups dependencies --level high` mostrando um achado a menos por commit
- [ ] 3.2 Após cada subida, rodar `yarn type-check`, `yarn test` e `yarn build` na raiz. Verificar com os três em 0; para `next`, abrir também `yarn --cwd packages/frontend build` e conferir que o `proxy.ts` de `src/` continua compilando
- [ ] 3.3 **[HUMANO]** Advisory sem correção publicada: o dono decide entre trocar o pacote, aceitar com prazo (entrada em `.github/audit-exceptions.json`, com `id`, `package`, `reason`, `reviewBy`) ou bloquear a entrega. Verificar com cada achado restante tendo a decisão registrada no PR e, se exceção, a entrada no arquivo

## 4. ESLint do backend e pacotes do frontend

- [ ] 4.1 Antes de mexer: capturar a saída de `yarn --cwd packages/backend lint:check` (deve estar limpa) e o resultado de `yarn --cwd packages/backend type-check`. Verificar com os dois saindo 0 (se não, parar e reportar: a linha de base de `enforce-ci-quality-gates` não está limpa)
- [ ] 4.2 Em `packages/backend/package.json`: `eslint ^9.39.2`, `@typescript-eslint/eslint-plugin` e `/parser` `^8.50.0`, `eslint-config-prettier ^10.1.8`; `yarn install`. Criar `packages/backend/eslint.config.mjs` (flat config) migrando as regras efetivas do `.eslintrc.js` (lista em `design.md` D3) e remover `.eslintrc.js` e `.eslintrc.json`. Verificar com `ls packages/backend/.eslintrc* 2>&1` sem arquivo e `yarn --cwd packages/backend lint:check` saindo 0
- [ ] 4.3 Provar que o lint ainda reprova: criar `packages/backend/src/_lint_probe.ts` com uma variável não usada e um import que viole `@nx/enforce-module-boundaries` (por exemplo, de um caminho de `packages/frontend`), rodar `lint:check`, ver as duas violações e apagar o arquivo. Verificar com o `lint:check` falhando citando `no-unused-vars` e `@nx/enforce-module-boundaries`, e depois `git status --short packages/backend/src` sem `_lint_probe.ts`
- [ ] 4.4 Se regra nova do `@typescript-eslint` 8 acusar código existente, desligá-la com comentário no `eslint.config.mjs` (design D3). Verificar com `yarn --cwd packages/backend lint:check` em 0 e `yarn --cwd packages/backend type-check` em 0
- [ ] 4.5 Frontend: remover `shadcn-ui` e `react-query` de `packages/frontend/package.json`; `yarn install`; acrescentar em `packages/frontend/CLAUDE.md` a linha de como adicionar componente (`npx shadcn@latest add <componente>`). Verificar com `grep -rnE "from ['\"](react-query|shadcn-ui)['\"]" packages/frontend/src` vazio, `yarn --cwd packages/frontend type-check` e `yarn --cwd packages/frontend build` em 0
- [ ] 4.6 Confirmar que `@types/geoip-country` e `@tanstack/react-query` seguem declarados. Verificar com `grep -nE '"(@types/geoip-country|@tanstack/react-query)"' packages/frontend/package.json` listando os dois

## 5. Porta de auditoria (backend/devops)

- [ ] 5.1 Escrever `scripts/audit-gate.test.mjs` (`node --test`) com os cinco casos do cenário da spec, usando saídas JSON simuladas de `yarn audit` (uma linha `auditAdvisory` por achado). Verificar com `node --test scripts/audit-gate.test.mjs` falhando por o script não existir
- [ ] 5.2 Implementar `scripts/audit-gate.mjs` (design D2): roda `yarn audit --groups dependencies --level high --json`, lê `.github/audit-exceptions.json` (criar com `[]` se não houver exceção), falha em achado alto/crítico sem exceção ou com `reviewBy` vencido, distingue falha de rede de achado. Verificar com `node --test scripts/audit-gate.test.mjs` passando e `node scripts/audit-gate.mjs` saindo 0 na árvore corrigida

## 6. CI e Dependabot (devops)

- [ ] 6.1 Criar `.github/workflows/security.yml` com o job `audit` (`pull_request` para `main`, `schedule` semanal, `permissions: contents: read`, `yarn install --frozen-lockfile`, `node scripts/audit-gate.mjs`; actions presas por SHA conforme `harden-github-actions`). Verificar com `python3 -c "import yaml;yaml.safe_load(open('.github/workflows/security.yml'))"` sem erro e `grep -n "continue-on-error\||| true" .github/workflows/security.yml` vazio
- [ ] 6.2 Criar ou estender `.github/dependabot.yml` com a entrada `npm` (raiz e `packages/*`, semanal, `groups`, `open-pull-requests-limit`); manter a entrada `github-actions` se existir. Verificar com `python3 -c "import yaml;print([u['package-ecosystem'] for u in yaml.safe_load(open('.github/dependabot.yml'))['updates']])"` listando `npm`
- [ ] 6.3 **[HUMANO]** Verificar em Settings > Code security se code scanning (CodeQL) está disponível para o repositório privado e decidir. Se sim, criar `.github/workflows/codeql.yml` (`github/codeql-action/init` e `analyze` por SHA, `languages: javascript-typescript`, `permissions: contents: read, security-events: write, actions: read`, PR para `main` e agenda semanal); se não, preencher "Decisão CodeQL" no `design.md`. Verificar com a aba Security > Code scanning mostrando um run (ou a seção do `design.md` preenchida)
- [ ] 6.4 Validar o gate: num PR descartável, adicionar uma dependência de runtime com advisory alto conhecido e confirmar a falha; depois descartar. Verificar com `gh pr checks <n>` mostrando `audit` falhando e passando no PR real
- [ ] 6.5 **[HUMANO]** Depois do merge na `main`, conferir que o alerta nº 1 do Dependabot fechou e que os novos alertas (agora com `yarn.lock`) foram todos tratados. Verificar com `gh api repos/odilonskt/projeto-feedback-prod/dependabot/alerts --jq '[.[]|select(.state=="open")]|length'` retornando 0 (ou só exceções registradas)

## Workflow follow-up

`qa` valida os cenários de zod, lint e remoção de pacotes por testes e leitura (sem backend no ar); `verifier` roda
build, testes e `yarn audit` de forma independente; `devops` analisa o CI (`security.yml`, `dependabot.yml`) e abre
issues para itens fora de escopo (mover `eslint`/`prettier` para `devDependencies`, atualizar `jest`); aplicar depois de
`enforce-ci-quality-gates` e junto de `harden-github-actions` (SHAs e `dependabot.yml`); arquivar só após revisão humana
(`openspec archive`).
