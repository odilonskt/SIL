## Why

Cada subagente (`backend`, `frontend`, `qa`, `verifier`, `devops`) gasta contexto e idas e vindas com coisas que um filtro barato resolveria. Medido (bytes/4): ler `tasks.md`/`design.md` de uma change custa ~2-5k tokens só para saber "quais são as próximas tasks e quem as executa"; a saída crua de `yarn lint` do frontend (64 erros, 669 avisos), `yarn test` e `yarn build` pode ser enorme; ler um arquivo TS inteiro para ver só as assinaturas é caro. O custo se repete a cada delegação.

Dois objetivos, um só servidor: **economia de tokens** (menos bytes lidos) e **fluidez** (menos releitura de contexto, menos idas e vindas entre o agente e a sessão principal, respostas curtas e acionáveis: "o que falhou, onde, qual a próxima task e quem a executa").

Um MCP também custa tokens (cada ferramenta entra na listagem do agente). Por isso a proposta é mínima (3 ferramentas, teto de 5), carregada só nos subagentes que ganham, com medição que prova ganho líquido e critério explícito de remoção.

## What Changes

- Novo servidor MCP **de desenvolvimento**, stdio, local e somente leitura, em `tools/dev-mcp/` (fora de `packages/`, fora dos workspaces, fora das imagens Docker). Sem relação com `packages/mcp` (MCP de afiliados do produto).
- 3 ferramentas, nomes e descrições de uma linha:
  - `change_status(name?)`: contagem `[x]`/`[ ]`, só as próximas N tasks abertas com o comando de verificação, o **agente executor** do grupo (`backend`, `frontend`, `devops`, `qa`...) e o **próximo passo do agent-flow** quando tudo está marcado (ex.: "pronto para qa"). Sem `name`, lista as changes com tasks abertas em uma linha cada.
  - `run_check(package, kind, filter?)`: allowlist fixa (`type-check`, `test`, `lint`, `build`); devolve exit code + só as falhas com teto de linhas; log completo em arquivo temporário cujo caminho é devolvido.
  - `repo_outline(path)`: assinaturas/exports de um arquivo TS/TSX sem corpos (API do TypeScript já instalada).
- Registro em `.claude/agents/{backend,frontend,qa,verifier,devops}.md` via `mcpServers` no frontmatter; **não** entra na sessão principal nem em `.mcp.json`.
- Medição antes/depois (bytes/4 das descrições + tokens economizados num cenário) e critério de remoção se não houver ganho líquido.
- Fora de escopo, com motivo:
  - `git_brief` e `issues_brief`: cortadas. `handoff.js` já entrega branch e árvore suja; `triage-issues.js` já entrega à sessão principal a fila com os defeitos devolvíveis ao dono (e a sessão principal não carrega o MCP); `git status -sb` custa pouco. Cortar também elimina `gh`/rede.
  - Orquestrar ou chamar agentes pelo MCP: agentes não se chamam (regra do repo; o roteamento é da sessão principal, skill `agent-flow`). O MCP apenas informa o próximo passo.
  - Qualquer escrita no repo ou no GitHub: o MCP é somente leitura, exceto o log temporário.
  - Mexer em `packages/mcp`, CI do produto, Docker ou `yarn.lock`; publicar o servidor.

## Capabilities

### New Capabilities
- `dev-mcp`: servidor MCP de desenvolvimento, somente leitura, que devolve resumos curtos e acionáveis (status de change com próximo executor, resultado de checagens, esqueleto de arquivos TS) para agentes.

### Modified Capabilities
Nenhuma.

## Impact

- Novos: `tools/dev-mcp/**` (servidor `.mjs` e testes `node:test`); uma linha em `docs/README.md` e um trecho curto em `docs/WORKFLOW.md`.
- Alterados: frontmatter de 5 arquivos em `.claude/agents/`.
- Dependências: nenhuma nova. `@modelcontextprotocol/sdk` 1.32.2 (mesma versão fixa de `packages/mcp`), `zod` 4.6.7 e `typescript` 5.4.5 já estão na `node_modules` da raiz (içados). Sem `package.json` que o Yarn leia em `tools/dev-mcp`: não toca `yarn.lock`. Se um dia precisar de dependência própria, a instalação é feita pelo usuário com `! yarn ...` (o hook bloqueia `yarn.lock`).
- Sem migração, sem env var, sem impacto em build/deploy do produto.
