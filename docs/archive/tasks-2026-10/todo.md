# Task List: Organizar o monorepo + MCP de divulgação

Plano: `tasks/plan.md`. Marque `[x]` ao concluir. Um commit por tarefa, `git add` só com caminhos explícitos
(há muito WIP não commitado, nunca `git add -A`).

## Phase 0: Segurança

- [ ] **T0 Baseline + branch** (XS)
  - **Critérios:** branch `chore/organize-monorepo` criada. `git status --short` salvo em `tasks/baseline-status.txt`.
    Resultado de `yarn type-check`, `yarn lint`, `yarn test` e `yarn build` anotado em `tasks/baseline-status.txt`
    (inclusive falhas que já existem, para não serem atribuídas à reorganização).
  - **Verificação:** os comandos acima rodam e a saída está registrada.
  - **Dependências:** nenhuma

## Phase 1: Organização

- [ ] **O1 Remover lixo versionado** (XS)
  - **Critérios:** `git rm 160` e `git rm` do `CUsers…redis-skill.txt`, depois de ler o conteúdo e confirmar que não
    há conteúdo útil que `memory/redis-core-best-practices.md` ou `docs/` ainda não tenha. Pasta vazia
    `packages/CUsers…` removida.
  - **Verificação:** `git status` mostra só as 2 remoções. `yarn install --frozen-lockfile` continua ok.
  - **Dependências:** T0 · **Arquivos:** `160`, `CUsers…redis-skill.txt`

- [ ] **O2 Docs da raiz → `docs/`** (mudança mecânica, ~25 renames)
  - **Critérios:** ficam na raiz só `README.md`, `CLAUDE.md`, `SECURITY.md`. O resto vai com `git mv` para
    `docs/{setup,deploy,security,architecture,archive}/` (agrupamento proposto no fim). `docs/README.md` é o índice.
    Links internos entre docs e os links do `CLAUDE.md` (`DOCKER.md`, `DEPLOY.md`, `ENVIRONMENT_VARIABLES.md`)
    apontam para os novos caminhos.
  - **Verificação:** `grep -rn "\](\./\?[A-Z_]*\.md)" docs README.md CLAUDE.md` sem link quebrado. Nenhum código
    ou config referencia os `.md` movidos (já conferido, só o cache `.nx/`).
  - **Dependências:** O1 · **Arquivos:** os `.md` da raiz, `docs/README.md`, `CLAUDE.md`

- [ ] **O3 Scripts da raiz → `scripts/`** (M)
  - **Decidido na leitura:** `fix-git.sh` é removido (apaga `.git` aninhados com `rm -rf` e sobrescreve o
    `.gitignore`, inclusive ignorando `yarn.lock`). `install-in-all.sh` é removido (redundante com `both:add` e
    workspaces).
  - **Critérios:** `dev.sh`, `prod.sh`, `run-docker-wsl.ps1` movidos para `scripts/`. `prod.sh`: `PROJECT_ROOT` passa a
    ser `$SCRIPT_DIR/..`. `dev.sh`: `cd "$(dirname "$0")/.."` no início (hoje assume cwd na raiz). As 12 referências
    em `package.json` e as 10 no `Makefile` apontam para `scripts/…`. O script `install:all` do `package.json`
    (que referencia o fluxo antigo) é revisado.
  - **Verificação:** `make help`, `yarn health` e `bash scripts/prod.sh status` rodam sem erro de caminho.
    `yarn dev:full --help` não quebra.
  - **Dependências:** O1 · **Arquivos:** `scripts/*`, `package.json`, `Makefile`

- [ ] **O4 Docs verdadeiras** (S)
  - **Critérios:** `README.md` reescrito e curto: o que o produto é (afiliados), mapa do monorepo, comandos
    (`nx`), índice de `docs/`. `CLAUDE.md`: Turborepo → Nx e comandos `nx run-many`, caminho de `docs/` e
    `scripts/`, menção ao `packages/mcp-server` (ao fim da M5). `package.json`: `description` real.
    `TURBOREPO_DIAGRAM.md` vai para `docs/archive/` (está errado) e `NX_GUIDE.md` fica como o guia vigente.
  - **Verificação:** cada comando listado no README roda ou foi conferido no `package.json`.
  - **Dependências:** O2, O3 · **Arquivos:** `README.md`, `CLAUDE.md`, `package.json`

- [ ] **S1 Spec Kit: instalado, sem `init`** (XS) — decisão do usuário: **OpenSpec é o fluxo oficial**
  - **Critérios:** CLI `specify-cli` 1.2.4.dev0 já instalado via `uv`. **Não rodar `specify init` neste repo.**
    O `CLAUDE.md` (tarefa A4) documenta "specs = OpenSpec; Spec Kit instalado, não usado aqui".
  - **Verificação:** `git status` sem `.specify/`.
  - **Dependências:** A1

## Phase 2: Contexto enxuto para agentes (plano aprovado)
- [ ] **A1** `CLAUDE.md` raiz < ~4 KB (hoje 10 KB), Turborepo → Nx, + `packages/backend/CLAUDE.md`
- [ ] **A2** Graphify como porta de entrada no `CLAUDE.md`; `graphify-out/` e `tasks/evidence/` no `.gitignore`
- [ ] **A3** `.claude/settings.json` do projeto: `permissions.deny` de `Read` em artefatos gerados; `enabledPlugins`
  sem nonprofits/cv se o escopo de projeto aceitar
- [ ] **A4** Seção de spec flow no `CLAUDE.md`

> Baseline (T0, feito): type-check ok, test ok, **lint falha** e **build falha** por WIP anterior. Ver
> `tasks/baseline-checks.txt`. Os checkpoints comparam com isso, não com "tudo verde".

### Checkpoint A: organização
- [ ] `yarn type-check`, `yarn lint`, `yarn test`, `yarn build` com o mesmo resultado do baseline (T0)
- [ ] Raiz tem só: configs, `README.md`, `CLAUDE.md`, `SECURITY.md`, compose/nginx/vercel, `docs/`, `scripts/`, `packages/`
- [ ] Revisão humana antes de seguir

## Phase 2: MCP

- [ ] **M1 `GET public-api/products` (listagem)** (S)
  - **Critérios:** em `PublicProductsController`, novo `GET` com `page`, `limit` (máx. 50, validado no servidor),
    `category`, `search`, reusando `ProductsService.findAll`. **Só produtos aprovados** (conferir o filtro de status
    em `findAll`; se não houver, aplicar no endpoint público). Mesmo stack de decorators/throttle do `random`.
  - **Verificação:** spec novo no estilo de `products.controller.spec.ts`: repassa filtros, limita `limit`, não vaza
    não aprovados. `cd packages/backend && yarn test --testPathPattern=public-products`.
  - **Dependências:** T0 · **Arquivos:** `products/public-products.controller.ts` (+ `.spec.ts`), possivelmente
    `products.service.ts`

- [ ] **M2 `GET public-api/metrics/{stats,top-products,clicks-by-marketplace}`** (M)
  - **Critérios:** novo `public-metrics.controller.ts` no módulo `analytics`, com o mesmo stack de guards e
    interceptor do M1. Chama `getUserStats`, `getUserTopProducts`, `getUserClicksByMarketplace` com
    `request.apiKeyUserId`. **Sem parâmetro `userId`.** `AnalyticsModule` importa `ApiKeysModule`.
  - **Verificação:** spec prova que o serviço recebe `apiKeyUserId` e que nenhuma rota lê `userId` de query/body.
    `yarn test --testPathPattern=public-metrics`. Sem `X-API-Key` → 401 (guard existente).
  - **Dependências:** T0 · **Arquivos:** `analytics/public-metrics.controller.ts` (+ `.spec.ts`),
    `analytics/analytics.module.ts`

- [ ] **M3 `packages/mcp-server` + ferramentas de produtos** (M)
  - **Critérios:** workspace com `package.json` (scripts `build`, `test`, `type-check`, `lint`, `dev`, para o Nx
    inferir), `tsconfig` estendendo `tsconfig.base.json`, `src/index.ts` (stdio), `src/client.ts` (fetch com
    `X-API-Key`, timeout, erro tipado, nunca ecoa a chave), `src/config.ts` (zod: `PROMO_API_URL`,
    `PROMO_API_KEY`). Ferramentas `list_products` e `get_random_product`, com schema zod de entrada.
    Deps: `@modelcontextprotocol/sdk`, `zod` (nada mais).
  - **Verificação:** Jest com `fetch` simulado: sucesso, 401, 403 (plano), timeout. Teste garante que a chave não
    aparece na mensagem de erro. `yarn nx build mcp-server`. Handshake `initialize` + `tools/list` por stdio devolve
    as 2 ferramentas.
  - **Dependências:** M1 · **Arquivos:** `packages/mcp-server/{package.json,tsconfig.json,src/index.ts,src/client.ts,src/config.ts}`
    e testes. Passa de 5 arquivos pelo scaffold, é aceitável por ser pacote novo.

- [ ] **M4 Ferramentas de métricas** (S)
  - **Critérios:** `get_stats`, `get_top_products`, `get_clicks_by_marketplace` chamando `public-api/metrics/*`.
    Descrições das ferramentas deixam claro que são somente leitura e do dono da chave.
  - **Verificação:** testes por ferramenta no mesmo padrão do M3. `tools/list` devolve 5 ferramentas.
  - **Dependências:** M2, M3 · **Arquivos:** `mcp-server/src/tools/metrics.ts` (+ teste), `src/index.ts`

- [ ] **M5 README do MCP** (XS)
  - **Critérios:** `packages/mcp-server/README.md`: como criar a API key (endpoint `api-keys` existente), as 2 env
    vars, exemplo de `.mcp.json` para o Claude Code, lista das 5 ferramentas, limites (plano com `apiEnabled`,
    60 req/min).
  - **Verificação:** seguir o README do zero em uma máquina limpa chega ao `tools/list`.
  - **Dependências:** M4 · **Arquivos:** `packages/mcp-server/README.md`, `docs/README.md`, `CLAUDE.md`

### Checkpoint B: MCP
- [ ] `yarn test`, `yarn type-check`, `yarn lint`, `yarn build` verdes (inclui o novo pacote)
- [ ] `tools/list` + 1 chamada real de `list_products` contra o backend local
- [ ] Revisão humana (usar `agent-skills:review` e `ponytail:ponytail-review` sobre o diff)

## Phase 3: Verificação no navegador

- [ ] **V1 Playwright + relatório de erros** (S)
  - **Critérios:** subir Postgres/Redis (`docker-compose`), backend (:3001) e frontend (:3000). Com `playwright-cli`
    abrir `/`, login, `dashboard`, `products`, `automations`, `affiliate-links`, `reports`, `settings`. Coletar
    erros de console, requisições falhas (4xx/5xx) e páginas que não carregam. Entregar a lista com rota, erro e
    evidência (screenshot em `tasks/evidence/`, que entra no `.gitignore` junto com `graphify-out/`, se você aprovar). Nada é corrigido nesta tarefa, só relatado.
  - **Verificação:** relatório em `tasks/verification-report.md`. Se algo não subir, o relatório diz até onde foi.
  - **Dependências:** Checkpoint B

---

## Apêndice: agrupamento proposto para O2 (a confirmar lendo os arquivos na O2)

| Destino | Arquivos |
|---|---|
| `docs/setup/` | `SETUP`, `QUICKSTART`, `GETTING_STARTED`, `RUN_PROJECT`, `QUICK_COMMANDS` (candidatos a consolidar) |
| `docs/deploy/` | `DEPLOY`, `PRODUCTION_SETUP`, `DOCKER`, `ENVIRONMENT_VARIABLES`, `TELEGRAM_DISCORD_SETUP` |
| `docs/security/` | `SECURITY_ISSUES`, `IP_SECURITY_IMPLEMENTATION` (`SECURITY.md` fica na raiz) |
| `docs/architecture/` | `DOCUMENTATION`, `REDIS_MODELING`, `PERFORMANCE`, `TESTING`, `CODE_STANDARDS`, `GIT_FLOW`, `NX_GUIDE` |
| `docs/archive/` | `CHECKLIST`, `P0_FIXES_IMPLEMENTATION`, `FRONTEND_IMPROVEMENTS`, `MARKETPLACE_CAROUSEL`, `DOCKER_VERIFICATION`, `TURBOREPO_DIAGRAM` |
