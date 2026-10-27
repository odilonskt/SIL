## Context

`skills-lock.json` é o formato da CLI de skills (versão 1; entrada com `source`, `sourceType`, `skillPath` e
`computedHash`). Não está confirmado, neste repositório, o algoritmo desse `computedHash` nem se a CLI aceita entradas
locais ou geradas por outra ferramenta. As skills `openspec-*` são geradas por `openspec update` (frontmatter
`generatedBy: "1.14.1"`); `agent-flow` e `nestjs-seguranca-solid` são do projeto; a origem de `playwright-cli` não está
registrada em lugar algum do repositório.

## Decisions

### D1. Manifesto próprio ao lado do `skills-lock.json`, em vez de estender o lock da CLI
- Escolhido: `skills-manifest.json` (nosso formato, nosso algoritmo documentado). O `skills-lock.json` continua sendo
  responsabilidade da CLI e não é tocado.
- Descartado: acrescentar as nove skills restantes ao `skills-lock.json` com `sourceType` inventado. Se a CLI regravar o
  arquivo (`update`), pode descartar ou rejeitar entradas que ela não conhece, e um hash calculado por nós num campo
  chamado `computedHash` mentiria sobre o algoritmo.
- Custo: duas fontes para a skill da Vercel (a CLI e o manifesto). Aceito: o manifesto cobre tudo que está em disco; o lock
  continua sendo a prova de origem para a skill que veio da CLI.
- **Passo humano (task 1.3):** se o dono preferir um lock único, verificar com a CLI de skills se ela aceita entradas
  `local`; em caso positivo esta decisão é revista antes de implementar.

### D2. Algoritmo do hash de uma skill
`sha256` sobre a concatenação, na ordem dos caminhos POSIX relativos à pasta da skill, de `<caminho>\n<sha256 do conteúdo>\n`.
O conteúdo é lido como bytes com `\r\n` convertido em `\n` (o `.gitattributes` já impõe `eol=lf`, a normalização cobre
checkouts atípicos). Incluir o caminho no hash faz renomear ou mover arquivo mudar o resultado; não há pasta ignorada, de
modo que `scripts/` e `references/` entram. Sem dependência: `node:crypto`, `node:fs`.

### D3. Origem declarada, não adivinhada
`origin` aceita: `vercel-labs/agent-skills` (confirmado pelo lock), `openspec@1.14.1` (confirmado pelo frontmatter),
`local` (agent-flow e nestjs-seguranca-solid: autoria do projeto) e, para `playwright-cli`, o valor que o dono confirmar
(provável: instalada pela própria CLI do Playwright). **Passo humano (task 1.2):** se a origem não puder ser confirmada,
registrar `origin: "desconhecida (revisada em <data>)"` e abrir issue; não inventar.

### D4. `varredura.sh`: documentar, não bloquear
Revisão de 2026-10-27 (leitura do arquivo inteiro): só `grep`, `find`, `sed`, `awk`, `printf`/`echo` sobre o diretório de
código recebido; nenhum acesso à rede, nenhuma escrita em arquivo, nenhum `eval`/`source`/`sudo`. O risco real é a skill
mudar depois: por isso o `sha256` do script e a data da revisão ficam no manifesto e uma alteração do arquivo exige nova
revisão (o verificador falha até o hash ser atualizado junto de `reviewedAt`). O modo no Git já é `100644`; o
verificador impede regressão para `100755`. A skill recomenda `bash <caminho>/varredura.sh`, que não depende do bit.

### D5. Ferramentas da IA de CI: manter `Skill`/`Task`, travar o alvo
`Skill` e `Task` são necessárias ao fluxo (prompt do `ai-task.yml`). Remover quebra o produto; o risco está em a IA mudar
o que elas carregam. Controles: (1) negar `Edit`/`Write` em `.claude/**`, `skills-lock.json` e `skills-manifest.json` no
passo da IA; (2) o job `publish` recusar patch nesses caminhos (segunda camada, independente do modelo); (3) CODEOWNERS e
verificador no PR (terceira camada, vale também para PRs humanos).
- Pendente de confirmar na documentação do Claude Code: se `Skill` aceita restrição por nome (`Skill(openspec-propose)`).
  Se aceitar, restringir a `openspec-propose`, `agent-flow` e as skills que os agentes pré-carregam; se não, ficar com a
  lista completa e a tabela de justificativa. **Passo humano/verificação da task 3.3.**
- Não confirmado: se `--disallowedTools` se aplica também dentro dos subagentes lançados por `Task`. O teste de
  ataque simulado de `harden-github-actions` (task 5.3) cobre; esta change reutiliza o resultado e, se a negação não
  valer em subagentes, a camada (2) é a que segura.

### D6. CODEOWNERS depende de configuração humana
Sem "Require review from Code Owners" na proteção da `main`, o `CODEOWNERS` não bloqueia nada. Esse ajuste é do dono
(Settings > Branches/Rulesets) e vem como task humana explícita, junto da atualização de `.github/BRANCH_PROTECTION.md`.

## Risks / Trade-offs

- Atrito: toda atualização de skill exige atualizar o manifesto (um comando: `node scripts/verify-skills.mjs --write`).
  Proposital: a revisão do diff da skill é o controle.
- Um verificador que o próprio PR pode alterar não protege contra um PR malicioso: por isso `scripts/verify-skills*` e o
  workflow estão no CODEOWNERS e o PR exige o dono.
- `--write` não pode rodar em CI (o job só verifica); em CI qualquer divergência é falha.

## Migration Plan

1. Teste do verificador, depois o verificador e o manifesto inicial (hashes do estado atual, revisados pelo dono).
2. Workflow `skills-integrity.yml` e `CODEOWNERS`.
3. Negações e validação de caminhos no `ai-task.yml` (depois de `harden-github-actions`).
4. Documentação; ajuste humano da proteção de branch.
5. Rollback: remover o workflow e o `CODEOWNERS`; o manifesto inerte não causa efeito.
