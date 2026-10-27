## Context

O `ai-task.yml` roda a IA com a chave da Anthropic, deixa a IA editar o workspace e publica com o `GITHUB_TOKEN` de
escrita no mesmo job. O que protege a chave e o token é só a lista `allowedTools` e a boa-fé do conteúdo da issue. A
`main` tem proteção de revisão humana para o PR, mas o roubo de chave/token acontece antes de qualquer revisão.

Fatos que moldam o desenho (todos verificados no repositório):
- `yarn install` executa `prepare: "husky || true"` (`package.json:39`), que define `core.hooksPath=.husky`.
- A IA tem `Edit`, `Write` e `Bash(git commit:*)`; subagentes (`.claude/agents/*.md`) declaram `tools: Read, Edit, Write,
  Bash, Grep, Glob`. Não está confirmado que a lista `allowedTools` do passo se aplique aos subagentes; o teste manual
  da task 5.3 verifica.
- O repositório é privado, `default_workflow_permissions` é `read` e `can_approve_pull_request_reviews` é `false`
  (`gh api repos/odilonskt/projeto-feedback-prod/actions/permissions/workflow`). O `can_approve_pull_request_reviews`
  é a opção "Allow GitHub Actions to create and approve pull requests": com `false`, o `gh pr create` do passo de
  publicação falha. É um ajuste humano, listado nas tasks.

## Decisions

### D1. Três jobs ligados por artefato (patch), não um job com passos
A IA entrega `git format-patch` mais `.ai-pr.md` como artefato; `publish` aplica num checkout limpo.
- Alternativa descartada: manter um job e limpar o workspace antes de publicar (`git clean`, remover `.git/hooks`).
  Frágil: qualquer arquivo ou configuração esquecida (`.git/config`, `.husky`, `core.hooksPath`) reabre o buraco.
- Alternativa descartada: `workflow_run` encadeando dois workflows. Mais complexo e perde o contexto da issue; o
  `needs` entre jobs resolve igual com artefato.
- O artefato é dado não confiável para o job `publish`: ele só lê patch e texto, nunca executa nada dele. O `.ai-pr.md`
  vira corpo de PR (texto), nunca é interpolado em shell: é passado por `--body-file`.

### D2. Hooks desativados por variável de ambiente do job, não por `git config`
`GIT_CONFIG_COUNT=1`, `GIT_CONFIG_KEY_0=core.hooksPath`, `GIT_CONFIG_VALUE_0=/dev/null` no `env:` do job têm precedência
sobre qualquer `.git/config` e a IA não altera o ambiente do job. Exige git >= 2.31 (o `ubuntu-latest` tem). Como nem o
job da IA roda `yarn install`, o `prepare` do husky nem executa; a variável cobre o caso de a IA criar `.git/hooks/*`.
O `deny` de `Edit/Write(.git/**)` é segunda camada.

### D3. A IA deixa de rodar `yarn test`, `yarn build` e `yarn type-check`
Esses comandos executam código escolhido pela IA (scripts do `package.json`, arquivos de teste) com a chave no
ambiente do processo. Não existe como dar a chave à IA e impedir que um filho a leia.
- Custo aceito: a IA perde a autoverificação por testes. A verificação passa a ser o CI do PR (`backend.yml`,
  `frontend.yml`) e a revisão humana; a seção "Achados" do PR registra "não verificado localmente pela IA".
- Alternativa descartada: manter só `yarn type-check`. É `tsc --noEmit` por script do `package.json`, editável pela
  IA: mesma exposição.
- Alternativa descartada: passar a chave por um proxy/gateway que injeta o header fora do runner. Mais seguro, mas é
  infraestrutura nova fora do escopo; fica como evolução.
- O prompt do passo (item 3, "Rode `yarn type-check`, `yarn test` e `yarn build`") muda: a IA não roda os comandos e
  declara no PR o que não verificou. **Decisão do dono (passo humano):** aceitar a perda de autoverificação.

### D4. `id-token: write`: remover e testar, com plano B restrito
A `claude-code-action` pode usar OIDC para obter o token do GitHub App do Claude quando não recebe `github_token`.
Plano: remover `id-token: write`; se o run falhar por falta de OIDC, passar `github_token: ${{ github.token }}`
(que no job da IA é somente leitura, então não dá escrita a quem o capturar). Se ainda assim a action exigir OIDC,
manter `id-token: write` só no job da IA, com comentário explicando, e registrar aqui. Resultado esperado a registrar
na task 5.2.

### D5. Fixar SHA, atualizar por Dependabot
Tag móvel (`@v4`) não é verificável; SHA é. Custo: atualização deixa de ser automática, por isso o Dependabot
(`github-actions`, semanal, PRs agrupados por ecossistema). Actions do próprio GitHub (`actions/*`) também ficam presas:
mesma regra, sem exceção, para o verificador de grep ser simples.
- Resolver o SHA com `gh api repos/<owner>/<repo>/git/ref/tags/<tag> --jq .object.sha`. Para tag anotada, o objeto é do
  tipo `tag`: seguir com `gh api repos/<owner>/<repo>/git/tags/<sha> --jq .object.sha` até o commit.
- Nunca copiar SHA de blog ou de outro repositório: resolver no repositório da action.

### D6. Ordem com `enforce-ci-quality-gates`
`enforce-ci-quality-gates` primeiro. Motivos: ela remove `oven-sh/setup-bun` (não faz sentido fixar uma action que
some), sobe `codecov-action` para v5 (fixar o SHA da v5, não o da v3) e remove o upload de artefato do `frontend.yml`; as
duas editam as mesmas linhas, então a ordem evita conflito. Se por qualquer motivo esta change for aplicada antes, o
executor NÃO fixa `setup-bun` nem `codecov@v3`: deixa a tarefa 2.x correspondente pendente e registra o motivo.

## Risks / Trade-offs

- Divisão do job: mais código no workflow e um artefato a manter. Mitigação: comandos fixos e curtos, verificação em PR
  descartável (task 5).
- A IA sem testes pode abrir PR com falha de build; o CI do PR pega, e o PR já passa por revisão.
- Validação de caminhos no `publish` pode recusar uma tarefa legítima que precise alterar `.claude/settings*.json` ou
  `.gitignore`: nesses casos o dono aplica a mudança manualmente (mesma regra do restante do repositório para
  permissões de agente).
- `GITHUB_TOKEN` não empurra em `.github/workflows/`, mas isso é limite da plataforma, não controle nosso: a checagem de
  caminhos do `publish` é o controle explícito.

## Migration Plan

1. `dependabot.yml` e SHAs (sem mudança de comportamento).
2. `permissions` no topo de cada workflow.
3. Divisão do `ai-task.yml`, testada em issue descartável antes de mergear (task 5).
4. Rollback: reverter o commit do `ai-task.yml`; os demais passos são independentes.
