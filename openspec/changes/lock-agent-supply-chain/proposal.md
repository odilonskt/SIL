## Why

As skills e os agentes em `.claude/` são instruções que o modelo obedece, e o `ai-task.yml` as executa em CI com a chave
da Anthropic. Hoje quase nada garante que o texto que está em `main` é o que foi revisado: uma alteração numa skill (por
um PR distraído, por um pacote atualizado ou pela própria IA numa execução anterior) vira instrução com poder de
execução. Quem sente: o dono (cadeia de suprimentos do agente) e todo PR que toque `.claude/`.

Verificado no repositório:

- **Só 1 de 10 skills tem origem e hash.** `skills-lock.json` (versão 1) lista apenas `vercel-react-best-practices`
  (origem `vercel-labs/agent-skills`, `skillPath` e `computedHash`). As outras nove, em `.claude/skills/`, não têm
  registro: `agent-flow`, `nestjs-seguranca-solid` (22 arquivos), `playwright-cli` (11), e as seis `openspec-*`
  (1 arquivo cada; o frontmatter diz `generatedBy: "1.14.1"`, ou seja, geradas pela CLI do OpenSpec). Não há script nem
  job que confira o lock: `grep -r skills-lock` só encontra a menção em `docs/WORKFLOW.md:83`.
- **Nada exige revisão específica para `.claude/` ou para os workflows.** `.github/BRANCH_PROTECTION.md` recomenda
  `--require-code-owner-review`, mas **não existe arquivo `CODEOWNERS`** no repositório, então a regra não protege nada.
- **A IA de CI pode editar as próprias instruções.** `ai-task.yml` dá `Edit` e `Write` à IA, sem negar `.claude/**`; os
  agentes em `.claude/agents/*.md` declaram `tools: Read, Edit, Write, Bash, Grep, Glob` e são lidos a cada subagente
  lançado. Uma execução induzida pela issue poderia ampliar as `tools` de um agente (ou alterar uma skill) e depois
  lançá-lo na mesma execução, ou deixar a alteração para o PR passar em revisão.
- **`Skill` e `Task` estão habilitadas no CI (`ai-task.yml`, `--allowedTools`), e são necessárias:** o prompt manda usar a
  skill `openspec-propose` (passo 1) e `agent-flow` (passo 2), e o `agent-flow` lança os subagentes (`Task`). Correção de
  fato frente ao briefing: não basta "remover" essas ferramentas; o que dá para fazer é impedir que a IA altere o que elas
  carregam e documentar por que cada ferramenta está habilitada.
- **`varredura.sh`.** `nestjs-seguranca-solid/scripts/varredura.sh` (9784 bytes) é o único script dentro de skills.
  Revisado nesta spec: só `grep`, `find`, `sed`, `awk`, `printf` e `echo` sobre o diretório recebido; sem rede, sem
  escrita em arquivo, sem `eval`, sem `sudo`. Correção de fato frente ao briefing: ele aparece como executável no disco do
  Windows (`-rwxr-xr-x`), mas **no Git todos os 115 arquivos de `.claude/skills` e `.claude/agents` têm modo `100644`**
  (nenhum executável), e a documentação o invoca como `bash <caminho>/varredura.sh` (`references/analise-falhas.md:92`).
  O `ai-task.yml` não habilita `Bash(bash:*)`, então a IA de CI não consegue rodá-lo.
- **Permissões do agente local.** `.claude/settings.json` só tem `deny` para `graph.json`, caches, `dist`, `.next`, `.nx`,
  `generated`, `yarn.lock` e `docs/archive`, e `skillOverrides`. Não há regra para `.env*`, e o Claude Code não pede
  confirmação para ler arquivos do projeto por padrão. Esse ajuste é decisão do dono e já está coberto pela change
  `add-secret-leak-prevention` (existe no disco); esta change **não** o repete.

## What Changes

- **Manifesto de skills** `skills-manifest.json` na raiz: uma entrada por pasta de `.claude/skills/` com `origin`
  (`vercel-labs/agent-skills`, `openspec@1.14.1`, `local` ou a origem confirmada de `playwright-cli`), `sha256` do
  conteúdo da pasta e, para cada arquivo dentro de `scripts/`, o hash, a data de revisão e o que ele faz (`reviewedAt`,
  `capabilities`). O `skills-lock.json` da CLI fica como está (ver `design.md` D1).
- **Verificador** `scripts/verify-skills.mjs` (Node, sem dependência, roda no Windows, no WSL e no CI) com teste de
  unidade: falha se existir pasta de skill fora do manifesto, entrada sem pasta, hash divergente, script de skill não
  declarado, ou arquivo de skill com modo executável no Git. Job de CI `skills-integrity` em todo PR.
- **`.github/CODEOWNERS`** exigindo o dono para `.claude/**`, `skills-lock.json`, `skills-manifest.json`,
  `scripts/verify-skills.mjs`, `.github/workflows/**`, `.github/CODEOWNERS` e `.husky/**`.
- **IA de CI não edita as próprias instruções:** `--disallowedTools` nega `Edit`/`Write` em `.claude/**`,
  `skills-lock.json` e `skills-manifest.json`; o job `publish` (de `harden-github-actions`) passa a recusar patches que
  toquem esses caminhos. As ferramentas habilitadas (`Skill`, `Task` etc.) ficam, cada uma justificada numa tabela em
  `docs/WORKFLOW.md`; nada novo é habilitado (sem `Bash(bash:*)`, `WebFetch`, `WebSearch`).
- **Documentação** em `docs/WORKFLOW.md`: seção "Skills e cadeia de suprimentos" (como atualizar uma skill: regenerar,
  revisar o diff, atualizar o manifesto no mesmo PR; como revisar um script de skill; por que `varredura.sh` se chama
  com `bash`).
- Fora de escopo: regras de `.env*` em `.claude/settings.json` (`add-secret-leak-prevention`); restringir `tools:` nos
  frontmatters de `.claude/agents/*.md` (candidato a change própria: `backend`, `frontend`, `qa` e `devops` têm `Bash`
  irrestrito localmente); assinar commits; pinar a CLI do OpenSpec; ligar a proteção de branch (ação humana).

## Capabilities

### New Capabilities
- `agent-supply-chain`: cada skill versionada tem origem e hash verificados em CI, scripts de skill são revisados e
  declarados, mudanças em `.claude/` exigem revisão do dono, e a IA de CI não altera as instruções que carrega.

### Modified Capabilities
<!-- nenhuma em `openspec/specs/` -->

## Impact

- Arquivos novos: `skills-manifest.json`, `scripts/verify-skills.mjs`, `scripts/verify-skills.test.mjs`,
  `.github/CODEOWNERS`, `.github/workflows/skills-integrity.yml`. Editados: `.github/workflows/ai-task.yml` (`claude_args`
  e, no job `publish`, a lista de caminhos recusados), `docs/WORKFLOW.md`, `.github/BRANCH_PROTECTION.md` (passo humano).
- Sem migration, sem variável de ambiente e sem dependência npm.
- **Ordem entre changes:** depois de `harden-github-actions` (que cria os jobs `ai-task`/`publish` e a validação de
  caminhos; esta change estende as mesmas duas listas) e depois de `add-secret-leak-prevention` apenas por coerência
  (não há dependência de arquivo). O novo workflow já nasce com actions presas por SHA e `permissions: contents: read`,
  como exige `harden-github-actions`.
- Quem atualiza uma skill passa a mexer no manifesto no mesmo PR (custo pequeno e proposital).
- Risco: o hash por conteúdo exige LF; o `.gitattributes` já força `eol=lf`, e o verificador normaliza as quebras de
  linha para não quebrar em checkout Windows.
