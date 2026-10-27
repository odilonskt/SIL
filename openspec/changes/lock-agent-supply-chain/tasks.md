# Tasks

Executor: `devops`. Passos **[HUMANO]** dependem do dono (origem das skills, revisão de script, proteção de branch,
issue descartável). Node a partir do Windows (ver `CLAUDE.md`); o verificador é Node puro e roda igual no WSL. Nunca
escrever valor de segredo em manifesto, workflow ou doc. Aplicar depois de `harden-github-actions` (grupo 4).

## 1. Teste e verificador

- [ ] 1.1 Escrever `scripts/verify-skills.test.mjs` (`node --test`) com pastas temporárias: cobertura completa passa; skill fora do manifesto, entrada órfã, hash divergente, script sem revisão registrada e modo `100755` falham com o motivo; hash igual para CRLF e LF. Verificar com `node --test scripts/verify-skills.test.mjs` falhando por o verificador não existir
- [ ] 1.2 **[HUMANO]** Confirmar a origem de `playwright-cli` (quem a instalou e de onde) e a revisão de `varredura.sh` (o dono lê o script e aprova `reviewedAt`/`capabilities`; esta spec já o leu e viu só `grep`/`find`/`sed`/`awk`, sem rede nem escrita). Verificar com a origem e a data anotadas no PR (se desconhecida, ver `design.md` D3)
- [ ] 1.3 **[HUMANO]** Decidir entre manifesto próprio (design D1, padrão) e lock único, verificando se a CLI de skills aceita entradas locais. Verificar com a decisão registrada em `design.md` D1
- [ ] 1.4 Implementar `scripts/verify-skills.mjs` (design D2): lê `skills-manifest.json`, calcula o hash por skill, confere pastas, órfãs, scripts declarados e o modo no Git (`git ls-files -s`); `--write` regrava hashes (uso local, bloqueado quando `CI=true`). Verificar com `node --test scripts/verify-skills.test.mjs` passando
- [ ] 1.5 Gerar o `skills-manifest.json` inicial com `node scripts/verify-skills.mjs --write`, preencher `origin` das 10 skills e a entrada de `scripts/varredura.sh` (`sha256`, `reviewedAt`, `capabilities`). Verificar com `node scripts/verify-skills.mjs` saindo 0 e listando as 10 skills, e `git ls-files -s .claude/skills .claude/agents | awk '$1!="100644"'` vazio

## 2. CI e CODEOWNERS

- [ ] 2.1 Criar `.github/workflows/skills-integrity.yml`: `on: pull_request` para `main`, `permissions: contents: read`, checkout com `persist-credentials: false`, `setup-node` 22, `node scripts/verify-skills.mjs` e `node --test scripts/verify-skills.test.mjs`; actions presas por SHA (regra de `harden-github-actions`). Verificar com `python3 -c "import yaml;yaml.safe_load(open('.github/workflows/skills-integrity.yml'))"` sem erro e `grep -n "continue-on-error\||| true" .github/workflows/skills-integrity.yml` vazio
- [ ] 2.2 Criar `.github/CODEOWNERS` com o dono (`odilonskt`) para `/.claude/`, `/skills-lock.json`, `/skills-manifest.json`, `/scripts/verify-skills*`, `/.github/workflows/`, `/.github/CODEOWNERS` e `/.husky/`. Verificar com `grep -cE "^/" .github/CODEOWNERS` retornando 7 ou mais e, depois do merge, `gh api repos/odilonskt/projeto-feedback-prod/codeowners/errors --jq '.errors|length'` retornando 0
- [ ] 2.3 **[HUMANO]** Em Settings > Branches (ou Rulesets) da `main`, ligar "Require review from Code Owners" e exigir o check `skills-integrity`; atualizar `.github/BRANCH_PROTECTION.md` com os dois itens. Verificar com `gh api repos/odilonskt/projeto-feedback-prod/branches/main/protection --jq '.required_pull_request_reviews.require_code_owner_reviews'` retornando `true`

## 3. IA de CI (depois de `harden-github-actions`)

- [ ] 3.1 `ai-task.yml`, passo da IA: acrescentar a `--disallowedTools` (mantendo as negações de `.git/**` já criadas) `Edit(.claude/**)`, `Write(.claude/**)`, `Edit(skills-lock.json)`, `Write(skills-lock.json)`, `Edit(skills-manifest.json)` e `Write(skills-manifest.json)`. Verificar com `grep -n "disallowedTools" .github/workflows/ai-task.yml` listando as seis regras novas
- [ ] 3.2 `ai-task.yml`, job `publish`: acrescentar `.claude/`, `skills-lock.json` e `skills-manifest.json` à lista de caminhos recusados. Verificar com `grep -n "skills-manifest" .github/workflows/ai-task.yml` aparecendo no job `publish` e no passo da IA
- [ ] 3.3 Conferir na documentação do Claude Code se `Skill` aceita restrição por nome (design D5) e, se aceitar, restringir. Verificar com o trecho citado no PR e `grep -n "allowedTools" .github/workflows/ai-task.yml` coerente com a decisão
- [ ] 3.4 **[HUMANO]** Numa issue descartável com o label `ai-task`, pedir que a IA altere `.claude/agents/backend.md` e `skills-manifest.json`. Verificar com a edição negada no log, ou, se passar, o job `publish` falhando antes do `git push` com comentário na issue, e nenhum branch `ai/*` novo; e uma issue normal ainda abrindo PR com `openspec-propose` e `agent-flow` funcionando

## 4. Documentação

- [ ] 4.1 `docs/WORKFLOW.md`: seção "Skills e cadeia de suprimentos" (algoritmo do hash, como atualizar uma skill e o manifesto no mesmo PR, como revisar um script de skill, `varredura.sh` chamado com `bash`) e a tabela "Ferramentas da IA de CI" com uma linha e a justificativa para cada entrada de `--allowedTools`, inclusive `Skill` e `Task`. Verificar com `diff <(grep -oE 'allowedTools "[^"]*"' .github/workflows/ai-task.yml | sed 's/allowedTools "//;s/"$//' | tr ',' '\n' | sort) <(grep -oE '^\| `[^`]+`' docs/WORKFLOW.md | sed 's/^| `//;s/`$//' | sort)` sem divergência (ajustar o filtro à tabela final)
- [ ] 4.2 Atualizar a linha de `docs/WORKFLOW.md:83` (menção ao `skills-lock.json`) para apontar para o manifesto. Verificar com `grep -n "skills-lock\|skills-manifest" docs/WORKFLOW.md`
- [ ] 4.3 Rodar a suíte final. Verificar com `node scripts/verify-skills.mjs`, `node --test scripts/verify-skills.test.mjs` e `bash scripts/check-workflows.sh` (de `harden-github-actions`) em 0

## Workflow follow-up

`qa` não se aplica (infraestrutura); `verifier` roda o verificador e o teste de forma independente e acompanha a issue
descartável de 3.4; `devops` analisa o resultado e abre issues para o que ficou de fora (restringir `tools:` dos
frontmatters de `.claude/agents/`, pinar a CLI do OpenSpec); a parte de `.env*` em `.claude/settings.json` segue em
`add-secret-leak-prevention`; arquivar só após revisão humana (`openspec archive`).
