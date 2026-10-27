## Why

Os workflows em `.github/workflows/` funcionam, mas deixam três riscos de cadeia de suprimentos abertos. Quem sente: o
dono do repositório (a chave da Anthropic, o `GITHUB_TOKEN` com escrita e o registro de imagens ficam expostos a código
que ele não escreveu) e todo PR (o runner executa código de terceiros por tag móvel).

**1. `ai-task.yml` junta a chave da IA, código editável pela IA e o token de escrita no mesmo job e workspace.**
Verificado no arquivo:
- Um único job (`permissions`: `contents`, `pull-requests`, `issues` em `write` e `id-token: write`, linhas 21-25) roda
  a IA e, no último passo, publica a branch com `GH_TOKEN` (linhas 87-103).
- O passo da IA habilita `Bash(yarn test:*)`, `Bash(yarn type-check:*)` e `Bash(yarn build:*)` (linha 64). Esses comandos
  executam scripts do `package.json` e testes que a própria IA pode editar, com `ANTHROPIC_API_KEY` no ambiente do
  processo.
- `yarn install` roda antes (linha 43) e o `prepare` da raiz é `husky || true` (`package.json:39`), o que aponta
  `core.hooksPath` para `.husky/`. A IA tem `Edit`/`Write` e `Bash(git commit:*)`: um hook editado por ela roda no
  `git commit` com a chave no ambiente. No passo final, o mesmo vale para `git push` (hook `pre-push`) com `GH_TOKEN`
  na URL do push e para qualquer hook criado em `.git/hooks`.
- O passo final usa `if: always() && !cancelled()` (linha 88): publica e abre PR mesmo quando o passo da IA falhou,
  com o que estiver no workspace.
- Nenhum passo do workflow usa OIDC diretamente, então `id-token: write` parece desnecessário com chave de API. Correção
  de fato frente ao briefing: isso **não está confirmado**. A `claude-code-action` pode trocar OIDC por um token do
  GitHub App do Claude quando não recebe `github_token` (e `docs/WORKFLOW.md` exige o App instalado). Por isso a
  remoção é testada num run real, com plano B em `design.md` (D4).

Mitigações que já existem e ficam: o label `ai-task` só é aplicado por quem tem permissão de triagem, o checkout usa
`persist-credentials: false`, e PR aberto com `GITHUB_TOKEN` não dispara outros workflows nem empurra em
`.github/workflows/`.

**2. Nenhuma action está presa a SHA.** Todas usam tag móvel (`@v3`, `@v4`, `@v5`, `@v9`, `@v1`): quem controla a tag
controla o código que roda no runner. Os pontos de maior risco são as que veem segredo ou token com escrita:
`anthropics/claude-code-action@v1` (chave da IA), `docker/login-action@v3`, `docker/build-push-action@v5`,
`docker/metadata-action@v5`, `docker/setup-buildx-action@v3` (`packages: write`, `backend-deploy.yml:99-135`), e as de
terceiros `codecov/codecov-action@v3` (`backend.yml:81`, `continuous-tests.yml:65`), `oven-sh/setup-bun@v1`
(`continuous-tests.yml:39`), `treosh/lighthouse-ci-action@v9` (`frontend.yml:98`) e `actions/github-script@v6`
(`pr-validation.yml:56`). Não existe `.github/dependabot.yml`, então nada avisa de versão nova.

**3. Permissões do token.** Só `continuous-tests.yml` declara `permissions:` no topo. Os demais dependem do padrão do
repositório (hoje `read`, verificado com `gh api repos/.../actions/permissions/workflow`; é configuração que alguém
pode mudar). O job `comment-on-pr` de `pr-validation.yml` não declara permissão alguma e comenta no PR.

**4. Lighthouse.** `frontend.yml:98-102` usa `temporaryPublicStorage: true`, que envia o relatório para armazenamento
público temporário (links acessíveis a quem tiver a URL) sem necessidade: `uploadArtifacts: true` já guarda o relatório
no próprio run.

Pontos positivos a preservar (verificados): nenhum workflow usa `pull_request_target`; nenhum `run:` recebe
`github.event.*` por interpolação (as ocorrências estão em `env:`, `if:` e expressões de número/SHA); o checkout do
`ai-task.yml` usa `persist-credentials: false`; `packages: write` fica só no job de build da imagem, que roda apenas em
`push`.

## What Changes

- Toda action de terceiros e as do GitHub passam a ser presas ao SHA do commit, com o número da versão em comentário
  (`uses: owner/repo@<sha> # v4.2.2`). Novo `.github/dependabot.yml` com o ecossistema `github-actions` (semanal) para
  propor as atualizações.
- Todo workflow declara `permissions: { contents: read }` no topo; cada job que precisa de mais declara só o extra
  (`packages: write` no build da imagem, `pull-requests: write` no `comment-on-pr`).
- `ai-task.yml` é dividido em três jobs: `ai-task` (tem a chave da Anthropic; só `contents: read` e `issues: read`; sem
  `yarn install` e sem executar scripts do repositório; hooks do git desativados por variável de ambiente do job),
  `publish` (só roda se o job da IA terminou com sucesso; sem a chave; aplica o patch num checkout limpo da `main` com
  hooks desativados e valida os caminhos alterados antes de publicar) e `report-failure` (só roda se a IA falhou;
  comenta na issue uma mensagem fixa com o link do run).
- `id-token: write` sai do `ai-task.yml`, a menos que o teste do passo humano prove que a action precisa dele; nesse
  caso fica só no job da IA, justificado em comentário.
- `treosh/lighthouse-ci-action` sem `temporaryPublicStorage` (mantém `uploadArtifacts`).
- Fora de escopo: mascaramento `|| true` / `continue-on-error` e `--frozen-lockfile` (change `enforce-ci-quality-gates`);
  configurar branch protection e a opção "Allow GitHub Actions to create and approve pull requests" (ação humana,
  registrada nas tasks); atualização de dependências npm pelo Dependabot (change `fix-dependency-vulnerabilities`);
  cache de `yarn` entre jobs; mover o build de imagem para outro registro.

## Capabilities

### New Capabilities
- `ci-workflow-hardening`: actions presas por SHA, permissões mínimas por job e pipeline de tarefas por IA que nunca
  junta a chave da IA, código editável pela IA e o token de escrita.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de CI -->

## Impact

- Arquivos: `.github/workflows/ai-task.yml`, `backend.yml`, `backend-deploy.yml`, `continuous-tests.yml`,
  `frontend.yml`, `pr-validation.yml`, `mcp.yml` (existe no checkout, ainda não versionado), os workflows novos de outras
  changes (por exemplo o `secret-scan.yml` de `add-secret-leak-prevention`) e o novo `.github/dependabot.yml`.
- `docs/WORKFLOW.md`: seção "Tarefas por IA" (a IA deixa de rodar `yarn test`/`build` no job da chave; a verificação é o
  CI do PR) e a tabela de CI.
- Sem migration e sem variável de ambiente. Nenhum segredo novo: o `ANTHROPIC_API_KEY` já existe.
- **Ordem entre changes:** aplicar `enforce-ci-quality-gates` primeiro. Ela troca `codecov@v3` por `v5`, remove o
  `setup-bun` e o upload de artefato sem consumidor e adiciona `--frozen-lockfile`; fixar SHA antes disso faria o
  executor fixar versões que somem em seguida e geraria conflito nas mesmas linhas. As duas não se sobrepõem em
  conteúdo: aquela torna o CI confiável, esta torna o CI seguro. Quem vier depois reaplica sobre o arquivo atual.
- `add-secret-leak-prevention` cria `secret-scan.yml` e `.husky/pre-commit`: o novo workflow também precisa cumprir a
  regra de SHA e de permissões; os hooks do `.husky` ficam desativados nos dois jobs do `ai-task.yml`.
- Risco: a divisão do `ai-task.yml` muda o comportamento (a IA perde `yarn test/build`). Decisão e alternativas em
  `design.md`.
