---
name: contexto-relatorio
disable-model-invocation: true
description: Atualiza o contexto do projeto (mapa do código, índice de docs, fila de issues, checkpoint) e monta um relatório curto do estado - o que mudou, PRs, CI, issues, o que falta de humano. Use com /contexto-relatorio ou "atualizar contexto", "monta relatório".
---

Barato primeiro: comandos locais, sem agente, antes de ler arquivo.

## 1. Atualizar contexto
1. Branch e árvore: `git status -sb`, `git log --oneline -15`, `git worktree list` (outras sessões dividem o checkout: confira o reflog antes de confiar).
2. Mapa do código: se existir `graphify` e `graphify-out/`, `graphify update .`; senão pule (nada de ler `graph.json`).
3. Índice de docs: compare `docs/*.md` com `docs/README.md`; liste os que faltam no índice e proponha a linha (não reescreva o índice).
4. Fila: `node .claude/hooks/triage-issues.js --next 3`; `gh pr list --state open` e `gh issue list --label mvp --limit 10`.
5. Checkpoint: se `.claude/checkpoint.md` existe, leia-o; ao final reescreva-o (<= 15 linhas, skill `limpar-contexto`).
6. Memória: o que for decisão ou armadilha nova e não está no código, uma linha em memória; não repita o que o `git log` já diz.

## 2. Relatório
Escreva `.claude/reports/AAAA-MM-DD.md` (pasta fora do git: não adicione) em pt-BR, no máximo 40 linhas:
- **Feito** desde o último relatório (PRs mesclados, com número).
- **Em andamento** (branches, PRs abertos, CI verde ou vermelho: `gh pr checks`).
- **Veredito dos agentes** da sessão (blocos `QA VERDICT`, `SECURITY VERDICT`, `REVIEW VERDICT`), uma linha cada.
- **Próximos 3** da fila.
- **Precisa de humano** (segredos, cobrança do Actions, AWS, decisão de produto).
- **Não verificado**: o que você não rodou. Nunca afirme teste que não rodou.

Responda ao usuário com o caminho do arquivo e 5 linhas de resumo. Não commite nem abra PR.
