## Context

Só `main` existe no remoto, e todo PR vai para ela. Workflows e docs assumem `develop` (e `staging`). Dois caminhos
reconciliam isso: mudar o código/docs para o fluxo real, ou criar as branches que o código/docs esperam.

## Decisions

### Decisão: `main` como tronco único

Adotar `main` como única branch de longa duração. Branches de trabalho curtas (`feature/*`, `fix/*`, `chore/*`,
`docs/*`, `ai/*`) saem de `main` e voltam por PR. Release é uma tag em `main`; hotfix é uma branch curta como qualquer
outra, sem `release/*` nem merge duplo.

Gatilhos dos workflows: `push` em `main` (mantém `main` verificada após o merge) e `pull_request` para `main` (cobre
qualquer nome de branch de trabalho). O gatilho `push` em `feature/**` é removido: com PR aberto ele duplica a execução, e
sem PR só gasta minutos de runner.

Por que esta: é o que já acontece (todos os PRs recentes, o `ai-task.yml` e o `pr-validation.yml` apontam para `main`);
há um único mantenedor e nenhum ambiente de staging amarrado a uma branch; é a menor mudança (ajustar texto e gatilhos,
sem criar infraestrutura nem processo novo).

### Alternativa descartada: criar `develop` (e `staging`)

Criar `develop` e proteger as duas branches deixaria workflows e docs corretos sem editá-los. Descartada porque:

- Adiciona um passo de merge (`develop` -> `main`) e a rotina de release/merge de volta sem benefício hoje: não há
  ambiente de integração separado, nem time grande, nem janela de release.
- Contradiz o que o restante do repositório já faz (`ai-task.yml` abre PR com `--base main`; `pr-validation.yml` só
  valida PR para `main`), então teria de ser mudado também, para o lado oposto.
- `staging` é um ambiente (existe como exemplo em `docs/ENVIRONMENT_VARIABLES.md`), não precisa ser uma branch.

Se um dia houver ambiente de staging ou equipe maior, reabrir a decisão com uma change própria.

## Risks / Trade-offs

- `main` recebe tudo: depende de branch protection e de CI bloqueante (change `enforce-ci-quality-gates`) para que um
  merge ruim não chegue à produção. A proteção de branch é ação manual do mantenedor.
- CI em push para `main` roda de novo o que o PR já rodou: custo de minutos aceito em troca de verificar o commit de
  merge real.

## Migration Plan

Mudança de configuração e texto, sem dados. Ordem: workflows e docs no mesmo PR. Reversão: `git revert` do PR.
