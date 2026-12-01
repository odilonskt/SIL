---
name: commit-pr
description: Escrever e validar a mensagem de commit (commitlint) e o corpo do PR do SIL, com branch certa e seções Verificado / Não verificado. Use ao commitar, abrir PR, nomear branch ou quando o hook commit-msg reprovar.
---

Só prepara. Commit, push e PR só com o pedido do usuário; o `pr-writer` redige, não executa.

## Antes de tocar no git (várias sessões dividem o checkout)
1. `git status`, `git log -5 --oneline`, `git reflog -8`. Outra sessão pode ter commitado ou dado push no seu trabalho.
2. Branch `<prefixo>/<descricao>` (feat, fix, chore, docs, ci, refactor, test, perf, build, style); nunca commit em `main`/`develop`.
3. Branch nova a partir de `origin/develop`: `git branch --unset-upstream`, senão o push vai para a develop.
4. `git add <caminhos>`, nunca `-A`. Não commite `.env*`, `.claude/checkpoint.md`, `.claude/tmp/`.

## Mensagem de commit
- Header até 100 caracteres, `tipo(escopo): assunto`, tipo e escopo em minúsculas, assunto sem ponto final e sem
  Start-Case/CAIXA ALTA. Tipos: feat fix docs style refactor perf test chore ci build revert.
- Linha em branco antes do corpo e antes do `Co-Authored-By`.
- **Nenhuma linha do corpo começa com `palavra:`**: o commitlint lê como rodapé e reprova
  ("footer must have leading blank line"). Escreva "Limite - só recupera..." ou frase corrida.
- Escreva em arquivo e valide antes: `node node_modules/@commitlint/cli/cli.js --edit <arquivo>` (exit 0), depois
  `git commit -F <arquivo>`. No PowerShell 5.1 não use pipe (injeta BOM e acusa "header vazio").
- Não corte a saída do hook (`Select-Object -First N`): o motivo vem depois do eco da mensagem.
- Worktree sem `.husky/_`: o hook não roda, a validação manual é a única barreira antes do CI.

## Push
`pre-push` exige nome de branch válido e Node igual ao `.nvmrc` (`nvm use`). Não use `--no-verify` sem perguntar.

## Corpo do PR
```
## Resumo
<o que mudou e por quê, 2-4 linhas>

Refs #N

## Verificado
- type-check: ok | testes: <N passaram, comando> | navegador: <o que foi aberto>

## Não verificado
- <o que ficou de fora e o motivo>
```
- `Refs #N`, nunca `Closes`/`Fixes`/`Resolves` (não fecham na `develop`; `yarn ci:agent pr --pr N` falha).
- Mudança visual: capturas de **antes** (código base) e **depois** (branch) em `antes/` e `depois/`, e o resultado
  (type-check, testes com números, o que foi visto no navegador). Sem captura, diga em "Não verificado".
- Cite o `BR-` quando mexer em regra de negócio. Nada de "100% testado" sem o número.
- O merge vira squash sozinho: o título do PR é o que fica; deixe-o no formato do header.
