## Why

O CI parece verificar qualidade, mas quase nada bloqueia um merge ruim, e parte dos steps altera o código que deveria
apenas checar:

- `backend.yml` e `frontend.yml` rodam lint e `format:check` com `|| true`; o type-check usa
  `yarn type-check || npm run type-check || echo "Type check script not found"`, que nunca falha.
- O backend **não tem** script `format:check` (só `format`, que escreve). O `yarn format:check || true` do
  `backend.yml` falha em silêncio por "comando não encontrado" e ninguém vê.
- `backend-deploy.yml` roda `yarn lint`, que no backend é `eslint ... --fix`: o runner reescreve arquivos e passa mesmo
  com violações corrigíveis. O modo só de checagem é `yarn --cwd packages/backend lint:check`. O mesmo ocorre no job
  `lint-all` do `continuous-tests.yml`.
- `pr-validation.yml` usa `npx eslint "src/**/*.ts"`; a regra do repositório proíbe `npx eslint` (resolve caminho
  quebrado) e o glob cobre menos que o `lint:check` (`src,apps,libs,test`).
- `backend.yml`, `frontend.yml` (5 jobs), `mcp.yml` e `continuous-tests.yml` usam `yarn install` sem
  `--frozen-lockfile`, embora o `yarn.lock` agora seja versionado: o CI pode resolver versões diferentes das testadas
  localmente. `continuous-tests.yml` ainda usa `bun install` no job de backend, sem lockfile do bun.
- `codecov/codecov-action@v3` (em `backend.yml` e `continuous-tests.yml`) é uma versão antiga e descontinuada.
- `frontend.yml` sobe o artefato `frontend-build` (`.next`) que nenhum job baixa: o job `lighthouse` refaz o build.

Quem sente: todo PR (a porta de qualidade é só aparente) e quem depende do CI para não regredir lint/tipos. Verificado
em 2026-10-27: `yarn --cwd packages/backend lint:check` passa hoje na árvore de trabalho (linha de base limpa para o
backend); a linha de base de `eslint .` do frontend e de `format:check` não foi medida (o lint do frontend não terminou
em 400 s numa execução local).

## What Changes

- Lint e type-check passam a ser portas reais (sem `|| true`, sem fallback `|| echo`, sem `continue-on-error`) em
  `backend.yml`, `frontend.yml`, `backend-deploy.yml` e `continuous-tests.yml`, usando sempre `lint:check` no backend.
- Adicionar o script `format:check` ao backend (`prettier --check`, mesmos globs do `format`) e tornar a checagem de
  formatação bloqueante; se a linha de base não estiver limpa, a limpeza entra num commit próprio antes de ligar a porta.
- Nenhum step de CI executa script que escreve em arquivos (`lint` com `--fix`, `format`).
- Todo `yarn install` de CI vira `yarn install --frozen-lockfile`; remover `bun install`/`setup-bun` de
  `continuous-tests.yml`.
- `codecov/codecov-action` na versão suportada (v5); `pr-validation.yml` usa `yarn --cwd packages/backend lint:check`.
- `frontend.yml`: remover o upload do artefato `frontend-build` sem consumidor.
- Nomes dos jobs existentes (`Lint Backend`, `Type Check Backend`, `Lint Frontend`, `Type Check Frontend`, ...) ficam
  iguais: `.github/BRANCH_PROTECTION.md` os cita como checks obrigatórios.
- Fora de escopo (apenas registrado): `continue-on-error` nos steps de **testes** do `continuous-tests.yml` e `yarn
  test:cov || true` do `backend.yml` (decisão sobre cobertura); consolidar workflows duplicados; o job
  `comment-on-pr` do `pr-validation.yml`, que afirma "todos os testes passaram" sem depender do job de validação;
  gatilhos de branch (change `align-branching-with-main`).

## Capabilities

### New Capabilities
- `ci-quality-gates`: lint, formatação e type-check bloqueiam o CI, installs são reproduzíveis e nenhum step reescreve
  arquivos.

### Modified Capabilities
<!-- nenhuma -->

## Impact

- `.github/workflows/backend.yml`, `frontend.yml`, `backend-deploy.yml`, `pr-validation.yml`, `continuous-tests.yml` e
  `mcp.yml` (este último existe no checkout mas ainda não está versionado; incluir só o `--frozen-lockfile`).
- `packages/backend/package.json`: novo script `format:check` (única edição fora de `.github/`, de infraestrutura de
  qualidade).
- `docs/WORKFLOW.md`: a seção "CI por pacote / Lacunas conhecidas" é atualizada ao concluir.
- Risco: ligar as portas pode expor violações existentes no frontend e em formatação; o PR que muda os workflows só é
  mergeado com CI verde, então qualquer violação é corrigida antes ou numa change própria.
- Coordena com `align-branching-with-main`, que edita os blocos `on:` dos mesmos arquivos (sem sobreposição de linhas).
