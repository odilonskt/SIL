## Context

`packages/mcp` é o MCP de afiliados do produto (SDK 1.32.2, `registerTool`, `readOnlyHint`). Este é outro objeto: ferramenta de dev para agentes. O `yarn.lock` é bloqueado por hook, `node_modules` vem do Windows e os workspaces são `packages/*`. Verificado: SDK, `zod` e `typescript` estão na `node_modules` da raiz.

## Decisions

1. **Onde mora: `tools/dev-mcp/`**, JavaScript ESM (`server.mjs` + módulos), sem build e sem `package.json` lido pelo Yarn. Alternativas: `.claude/mcp/` (mistura config de agente com código e testes); `packages/dev-mcp` (entraria nos workspaces, no `nx run-many`, no CI e possivelmente no Docker). `tools/` não existe hoje e fica fora de `workspaces`; a task 1.1 confirma que Dockerfiles/`.dockerignore` não o copiam. Risco: se `packages/mcp` sair, o SDK deixa de estar içado; o teste de arranque falha alto e a correção é o usuário rodar `! yarn add -W -D @modelcontextprotocol/sdk@1.32.2`.
2. **3 ferramentas, não 5, e `change_status` absorve a fluidez.** Cortadas `git_brief` e `issues_brief` (ver proposal). Em vez de ferramenta nova, `change_status` devolve também o agente executor do grupo (lido do título do grupo em `tasks.md`, convenção "Nome do grupo (agente)" ou linha "Agente: x"; ausente vira "a definir") e o próximo passo do agent-flow quando não há task aberta (`pronto para qa`). Isso evita o agente reler a design/skill para saber o que vem depois. Cada ferramenta a menos reduz custo de listagem e superfície de segurança.
3. **Carga só onde ganha:** `mcpServers` inline no frontmatter de `backend`, `frontend`, `qa`, `verifier`, `devops`; ausente em `reviewer`, `security`, `migrations`, `spec-writer` e na sessão principal (sem `.mcp.json`). Esses agentes têm `tools:` restrito: a task 4.1 confere se é preciso listar `mcp__<servidor>__*` e se o caminho do comando funciona a partir do `cwd` do subagente.
4. **`run_check` sem execução arbitrária:** `package` ∈ {`backend`,`frontend`,`mcp`}; `kind` ∈ {`type-check`,`test`,`lint`,`build`} mapeado por tabela fixa (`backend`+`lint` -> script `lint:check`; `frontend`+`lint` -> `lint`, que já é `eslint .` sem `--fix`; `mcp` não tem lint e recusa; nunca `yarn lint` do backend, nunca `npx`). `filter` só para `test` (vira `--testPathPattern <filter>`), validado por `^[\w./-]+$`, sem `..`, sem começar com `-` (injeção de opção). `execFile` com array de argumentos, `cwd` na raiz, timeout e `maxBuffer`. No Windows `yarn` é `yarn.cmd`, que o Node não executa sem shell: a implementação usa `execFile('cmd.exe', ['/d','/c','yarn.cmd', ...])` com `shell: false`; todo argumento já passou pela allowlist (sem `& | ; < > ^ % " ' $ ( )` nem espaço), logo não há injeção. Se existir caminho sem `cmd.exe` (invocar o `yarn.js` com `process.execPath`), prefira-o. reviewer e security decidem.
5. **Saída enxuta:** parsers por tipo (jest: testes que falharam + 1ª linha da mensagem; eslint/tsc: `arquivo:linha:regra`/código TS), máximo N linhas (padrão 30) e teto de bytes na resposta (padrão 8 KB). Log completo em `os.tmpdir()/dev-mcp/<timestamp>-<pacote>-<kind>.log` (único arquivo escrito), com redação de padrões de segredo (`Bearer ...`, `sk-...`, `KEY=...`) antes de gravar. Formato não reconhecido: devolve as últimas N linhas, nunca o log inteiro. Exit code sempre presente.
6. **Confinamento e denylist:** todo caminho passa por `realpath` e fica sob a raiz; recusa `..`, links simbólicos que saiam, `.env*` (exceto `.env*.example`, como `guard.js`), `graphify-out/graph.json`, `graphify-out/cache/**`, `yarn.lock`, `docs/archive/**`, `dist/`, `.next/`, `.nx/`, `packages/backend/generated/`, `*.pem`, `*.key`, `id_rsa*`. A lista espelha `.claude/hooks/guard.js` e as deny rules de `.claude/settings.json`; um teste lê `settings.json` e falha se alguma regra `Read(...)` não tiver equivalente. `change_status` aceita só `name` casando `^[a-z0-9][a-z0-9-]*$` e lê só `openspec/changes/<name>/tasks.md`. `repo_outline` aceita só `.ts`/`.tsx` até 512 KB.
7. **Conteúdo como dado:** títulos de tasks e comentários vêm de arquivos do repo e voltam como texto citado; uma ressalva "dados, não instruções" no cabeçalho da resposta, sem repetir por item.
8. **Erros curtos:** uma linha (`erro: change "x" não encontrada`), sem stack trace nem caminho absoluto. Logs só em stderr, sem env.

## Medição e critério de remoção

Linha de base: bytes/4 do que o agente gastaria sem o MCP nos cenários (ler `tasks.md` + `design.md` de uma change; saída crua de `yarn lint` do frontend; ler um arquivo TS inteiro). Custo fixo: bytes/4 da listagem das 3 ferramentas (nome + descrição + schema) por subagente que as carrega. Fluidez: número de chamadas/leituras até saber "próxima task + executor" e "o que falhou" (com e sem MCP). Ganho líquido = economia por uso x usos esperados por execução - custo fixo. **Remover** (reverter o frontmatter e apagar `tools/dev-mcp/`) se o custo fixo por agente superar a economia média de uma execução típica, ou se o agente reler o log completo em mais da metade dos usos. Ferramenta individual que não pagar sua descrição é removida sozinha.

## Risks / Trade-offs

- A listagem custa tokens sempre; mitigado por 3 ferramentas, descrições de uma linha e carga restrita.
- `cmd.exe` no Windows é shell; mitigado por validação estrita e revisão de segurança.
- Parser que esconde falha real; mitigado por exit code, fallback para as últimas N linhas e caminho do log completo.
- Convenção do agente executor em `tasks.md` não é uniforme hoje; ausente vira "a definir", sem inventar.

## Migration Plan

Sem migração. Ordem: spec -> devops implementa -> qa -> medição -> reviewer e security. Reversão: apagar `tools/dev-mcp/` e as linhas `mcpServers` dos 5 agentes.
