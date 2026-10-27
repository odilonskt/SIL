## Why

A `main` não tem nenhuma proteção, e a documentação diz o contrário. Verificado em 2026-10-27 com `gh` autenticado como
administrador (`viewerPermission: ADMIN`) no repositório `odilonskt/projeto-feedback-prod` (`visibility: PRIVATE`,
conta de usuário, não organização):

- `gh api repos/.../branches/main/protection`, `.../rulesets` e `.../rules/branches/main` respondem **403** com
  "Upgrade to GitHub Pro or make this repository public to enable this feature": no plano gratuito, um repositório
  privado não pode ter proteção de branch nem rulesets. Hoje qualquer pessoa com escrita faz push direto e force-push
  na `main`, sem review nem checks.
- `gh api repos/.../secret-scanning/alerts` responde **404** "Secret scanning is disabled on this repository": não há
  secret scanning nem push protection (e este repositório já teve um segredo commitado; ver
  `rotate-leaked-env-secrets`).
- Já funcionam: Dependabot alerts (`.../vulnerability-alerts` responde 204 e há um alerta aberto).
- No repositório não existem `.github/CODEOWNERS` nem `.github/dependabot.yml` (`git ls-files` não lista nenhum).
- `.github/BRANCH_PROTECTION.md` (174 linhas) descreve a proteção como se existisse e traz instruções que não funcionam:
  - `gh repo rule create ...` (linhas 9, 15 e 20): o `gh` 2.85.0 não tem esse comando; `gh ruleset` só tem `check`,
    `list` e `view`.
  - `gh api repos/{owner}/{repo}/rules` (linhas 118 e 121): endpoint inexistente (responde 404).
  - `.github/branch-protection.yml` (linhas 85-112), apresentado como recurso do "GitHub Advanced Security": não é um
    arquivo lido pelo GitHub (a confirmar; o recurso nativo são regras via API/UI).
  - Os "status checks obrigatórios" misturam nomes de **workflow** (`Backend CI/CD - Testes e Build`, `Frontend CI/CD -
    Build Produção`) com nomes de **job**; o GitHub só reconhece nomes de job (`Testar Backend`, `Lint Backend`,
    `Type Check Backend`, `Build Frontend (Produção)`, `Lint Frontend`, `Type Check Frontend`, `Validar Pull Request`).
  - "Require deployment to succeed" (linha 43): nenhum workflow declara `environment:`, a exigência travaria todo merge.
  - A seção "Políticas Importantes" (linhas 163-170) afirma "NENHUM push direto" e "NENHUM force push" como regras
    vigentes; não são.
- Armadilha de checks obrigatórios: `backend.yml`, `frontend.yml` e `mcp.yml` filtram `pull_request` por `paths`; um
  check obrigatório que não roda (PR sem mudança naquele pacote) fica "Expected" para sempre e bloqueia o merge. Só
  `pr-validation.yml` (`Validar Pull Request`) roda em todo PR para `main`.

Quem sente: o dono, que acredita ter uma proteção que não existe, e qualquer fluxo automatizado (o `ai-task.yml` abre PRs
sozinho) que chegue à `main` sem barreira.

## What Changes

O que o agente `devops` entrega **no repositório** (sem tocar nas configurações do GitHub):
- `.github/CODEOWNERS` com o dono do repositório nos caminhos sensíveis.
- `.github/dependabot.yml` com os ecossistemas `github-actions`, `npm` e `docker`. As entradas `github-actions` e `npm`
  são das changes `harden-github-actions` e `fix-dependency-vulnerabilities`: quem aplicar primeiro cria o arquivo, os
  demais **acrescentam**; esta change garante o estado final com os três e acrescenta `docker` (backend e frontend).
- `.github/BRANCH_PROTECTION.md` reescrito para refletir a realidade: estado atual (sem proteção, e por quê), o que o
  plano permite, comandos que existem, nomes de job reais e a armadilha dos `paths`.

O que é **decisão ou ação HUMANA** (fica em `tasks.md` como tal, com a decisão registrada em `design.md`):
- Escolher o caminho: GitHub Pro (ou organização) para ter proteção/rulesets em repositório privado, tornar o
  repositório público (**não** antes de rotacionar e decidir a purga do histórico), ou aceitar o risco com compensações.
- Ligar proteção de branch/ruleset, secret scanning e push protection (se o plano oferecer).
- Fora de escopo: aplicar a proteção por script; pagar/mudar de plano; `Allow GitHub Actions to create and approve pull
  requests` (é de `harden-github-actions`); fixar actions por SHA (idem); o conteúdo das entradas `npm` do Dependabot
  (`fix-dependency-vulnerabilities`).

## Capabilities

### New Capabilities
- `repo-protections`: o que o repositório declara (CODEOWNERS, Dependabot) e documenta com verdade sobre proteção de
  branch, e o que depende de decisão humana no GitHub.

### Modified Capabilities
<!-- nenhuma em `openspec/specs/` -->

## Impact

- Arquivos: `.github/CODEOWNERS` (novo), `.github/dependabot.yml` (novo ou estendido), `.github/BRANCH_PROTECTION.md`
  (reescrito), `docs/README.md` só se a linha do índice precisar de ajuste (a change `trim-and-index-docs` já a indexa).
- Sem código de produto, sem migration, sem variável de ambiente. As configurações do GitHub (proteção, secret scanning)
  não são arquivos do repositório: só o dono muda.
- Coordena com `enforce-ci-quality-gates` (os checks só têm valor depois que lint e type-check deixarem de ter
  `|| true`; a proteção só deve exigir checks que de fato falham) e com `align-branching-with-main` (que cita
  `BRANCH_PROTECTION.md` e a proteção como ação do mantenedor).
- Correção de fato frente ao briefing: confirmado o 403 de proteção e rulesets e o 404 de secret scanning; acrescentado
  que `gh repo rule create` não existe, que os nomes de checks do documento estão errados, e que os filtros de `paths`
  tornam perigoso exigir `Testar Backend`/`Build Frontend` como obrigatórios.
