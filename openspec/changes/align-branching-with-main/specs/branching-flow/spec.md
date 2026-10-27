## ADDED Requirements

### Requirement: Gatilhos de CI refletem as branches que existem
Os workflows `backend.yml`, `frontend.yml`, `mcp.yml` e `backend-deploy.yml` SHALL disparar em `push` para `main` e em
`pull_request` para `main`, e SHALL NOT referenciar `develop` nem `staging`. Os filtros `paths` SHALL NOT citar arquivos
que não existem no repositório (`turbo.json`).

#### Scenario: Nenhuma branch inexistente nos gatilhos
- **WHEN** o desenvolvedor roda `grep -nE "develop|staging" .github/workflows/*.yml`
- **THEN** a saída é vazia

#### Scenario: Nenhum filtro para arquivo inexistente
- **WHEN** o desenvolvedor roda `grep -n "turbo.json" .github/workflows/*.yml`
- **THEN** a saída é vazia

#### Scenario: Push em main roda o CI do pacote alterado
- **WHEN** um PR que altera `packages/frontend/**` é mergeado em `main`
- **THEN** o workflow `frontend.yml` é disparado pelo `push` em `main`

#### Scenario: Branch de trabalho de qualquer nome é verificada pelo PR
- **WHEN** um PR de uma branch `chore/x` ou `fix/x` para `main` altera `packages/backend/**`
- **THEN** o `backend.yml` roda pelo gatilho `pull_request`, sem depender do nome da branch

#### Scenario: Sem execução duplicada em branch com PR
- **WHEN** o desenvolvedor lê o bloco `on:` de `backend.yml`, `frontend.yml` e `mcp.yml`
- **THEN** `push` lista apenas `main`, e não há gatilho `feature/**`

### Requirement: A documentação descreve o fluxo real de branches
`docs/GIT_FLOW.md`, `docs/WORKFLOW.md` e `docs/CODE_STANDARDS.md` SHALL descrever `main` como única branch de longa
duração e PRs sempre para `main`, e SHALL NOT instruir a criar, partir de ou abrir PR para `develop`.

#### Scenario: Docs sem develop como base
- **WHEN** o desenvolvedor roda `grep -n -i "\bdevelop\b" docs/GIT_FLOW.md docs/WORKFLOW.md docs/CODE_STANDARDS.md`
- **THEN** a saída é vazia, ou cada ocorrência está em frase que explica que `develop` não é usada

#### Scenario: Guia de branches é executável
- **WHEN** um desenvolvedor segue `docs/GIT_FLOW.md` do início ao fim
- **THEN** todo comando citado funciona com as branches que existem no remoto (`git switch -c feature/x main`, PR para `main`), sem exigir `git flow init`

#### Scenario: Tabela de CI bate com os workflows
- **WHEN** o desenvolvedor compara a seção "CI por pacote" de `docs/WORKFLOW.md` com o bloco `on:` de cada workflow
- **THEN** a coluna "Roda quando" descreve `push` em `main` e PR para `main` para `backend.yml`, `frontend.yml`, `mcp.yml` e `backend-deploy.yml`

#### Scenario: Decisão registrada
- **WHEN** o desenvolvedor lê `docs/GIT_FLOW.md`
- **THEN** o documento afirma que `main` é o tronco único e aponta para `openspec/changes/align-branching-with-main/design.md` (ou, após arquivar, para o registro da decisão)
