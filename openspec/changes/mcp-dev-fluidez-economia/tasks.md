# Tasks

## 1. Testes e base do servidor (devops)

- [x] 1.1 Confirmar que `tools/` não é copiado por Dockerfiles nem listado em `workspaces`, e criar `tools/dev-mcp/` com `server.mjs` (SDK `registerTool`, `readOnlyHint: true`, descrições de uma linha) e um módulo `guard.mjs` (confinamento por `realpath`, denylist espelhando `guard.js`/`settings.json`, teto de bytes, redação de segredos); escrever antes os testes `node:test` (path traversal, `.env`, symlink, denylist x `settings.json`, teto, redação). Verificar com `node --test tools/dev-mcp/` e `node tools/dev-mcp/server.mjs` respondendo `initialize`
- [x] 1.2 Teste de contrato de `tools/list`: no máximo 5 ferramentas, nomes esperados, descrição de uma linha até 120 caracteres. Verificar com `node --test tools/dev-mcp/`

## 2. Ferramentas (devops)

- [x] 2.1 Testes e implementação de `change_status` (nome `^[a-z0-9][a-z0-9-]*$`, só `tasks.md`, contagem, próximas N, comando de verificação, executor do grupo ou "a definir", próximo passo quando tudo marcado, lista sem `name`, erro curto para inexistente/inválido). Verificar com `node --test tools/dev-mcp/` e chamando a ferramenta numa change real (ex.: `dashboard-completo`) e conferindo que a resposta é menor que o `tasks.md`
- [x] 2.2 Testes e implementação de `run_check` (tabela fixa package x kind, `filter` só em `test` com `^[\w./-]+$`, sem `..`, sem `-` inicial, `execFile` sem shell, `cmd.exe /d /c yarn.cmd` no Windows, timeout e `maxBuffer`, parsers jest/eslint/tsc com fallback para as últimas N linhas, log temporário redigido, truncamento com aviso). Testes com `execFile` espiado para filtro malicioso (`; rm`, `$(...)`, crase, espaço, `--help`, `../x`) e combinações fora da allowlist. Verificar com `node --test tools/dev-mcp/` e uma chamada real de `type-check` do `mcp` com exit 0 e `git status --porcelain` idêntico antes e depois
- [x] 2.3 Testes e implementação de `repo_outline` (API do TypeScript, sem corpos, só `.ts`/`.tsx` até 512 KB, confinamento e denylist). Verificar com `node --test tools/dev-mcp/` e a resposta para um service do backend ser pelo menos 5x menor que o arquivo

## 3. Registro nos agentes e documentação (devops)

- [ ] 3.1 Adicionar `mcpServers` inline ao frontmatter de `backend`, `frontend`, `qa`, `verifier` e `devops` (e `mcp__...` em `tools:` se necessário), sem `.mcp.json` e sem tocar os demais agentes; conferir que o comando funciona a partir do `cwd` do subagente. Verificar com `grep -l mcpServers .claude/agents/*.md` listando exatamente os 5 e um subagente listando as 3 ferramentas
- [x] 3.2 Documentar em `docs/WORKFLOW.md` (trecho curto: o que são as 3 ferramentas, que a sessão principal não as carrega, como remover) e adicionar a linha em `docs/README.md`. Verificar com `grep -n dev-mcp docs/README.md docs/WORKFLOW.md`
- [x] 3.3 Dependência: nenhuma nova. Se o SDK não resolver pela raiz, parar e pedir ao usuário `! yarn add -W -D @modelcontextprotocol/sdk@1.32.2` (hook bloqueia `yarn.lock`). Verificar com `git diff --stat yarn.lock` vazio e `git diff --name-only -- packages` sem mudanças desta change

## 4. QA (qa)

- [ ] 4.1 Validar os cenários da spec ponta a ponta com o servidor real: travessia, `.env`, symlink, filtro malicioso, change inexistente, teto/truncamento, somente leitura (`git status --porcelain` idêntico), e que o agente restrito por `tools:` enxerga as ferramentas. Verificar com os comandos de cada cenário e `QA VERDICT: PASS`

## 5. Medição de tokens (devops)

- [ ] 5.1 Medir bytes/4: (a) listagem das 3 ferramentas (nome + descrição + schema) por subagente; (b) `tasks.md`+`design.md` de uma change grande vs. `change_status`; (c) saída crua de `yarn lint` do frontend vs. `run_check`; (d) arquivo TS inteiro vs. `repo_outline`; (e) nº de chamadas até "próxima task + executor". Registrar a tabela e o ganho líquido por agente em `docs/WORKFLOW.md`. Verificar com a tabela presente e `net = economia por uso x usos - custo fixo` calculado
- [ ] 5.2 Aplicar o critério de remoção: se o custo fixo superar a economia média, ou se o log completo for relido em mais da metade dos usos, remover a ferramenta (ou o servidor: reverter os 5 frontmatters e apagar `tools/dev-mcp/`). Verificar com a conclusão "manter" ou "remover" escrita no registro e, se "remover", `grep -rn dev-mcp .claude docs` vazio

## 6. Revisão (reviewer, security)

- [ ] 6.1 `reviewer` revisa a change contra a spec. Verificar com `REVIEW VERDICT: APPROVE`
- [ ] 6.2 `security` revisa execução de comandos (`cmd.exe`, allowlist, injeção de opção), leitura de arquivos (confinamento, symlink, denylist) e redação de segredos. Verificar com `SECURITY VERDICT` sem achados abertos

## Workflow follow-up

Executar na ordem: spec -> devops (grupos 1 a 3) -> qa (grupo 4) -> medição (grupo 5) -> reviewer e security (grupo 6). Depois de aprovado, `openspec validate mcp-dev-fluidez-economia --strict` e arquivar (`/opsx:archive`) após a revisão; devops faz a análise de ambiente antes. Nenhum agente chama outro: o roteamento é da sessão principal (`agent-flow`).
