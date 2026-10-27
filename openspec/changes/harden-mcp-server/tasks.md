# Tasks

Executor: `backend` (escopo `packages/mcp`; o pacote é Node/TypeScript com Jest). Passos **[HUMANO]** dependem de
decisão ou de um cliente MCP real. Rodar Node a partir do Windows (ver `CLAUDE.md`): em WSL use
`cmd.exe /c "cd /d <caminho Windows> && yarn ..."`. Nunca colocar valor real de chave em teste, README ou log: usar
valores fictícios óbvios como nos testes atuais.

## 1. Testes antes do código

- [ ] 1.1 `src/config.spec.ts`: acrescentar os cenários de URL (http remoto recusado; `127.0.0.1`, `localhost` e `[::1]` em http aceitos; https remoto aceito e sem barra final; usuário/senha recusados sem ecoar `usuario`/`senha`). Verificar com `yarn --cwd packages/mcp test config` falhando nos casos novos
- [ ] 1.2 `src/api-client.spec.ts`: acrescentar `init.redirect === 'error'`; `TypeError` do fetch vira `ApiError` sem a chave; `Content-Length` de 3 000 000 rejeita sem ler; `ReadableStream` de 3 MiB sem `Content-Length` rejeita e cancela o fluxo; JSON de 10 KB passa; 403 com corpo de 3 MiB cai no texto genérico. Verificar com `yarn --cwd packages/mcp test api-client` falhando nos casos novos
- [ ] 1.3 Novo `src/untrusted.spec.ts` para `sanitizeUntrusted` (corte em 1000 com sufixo `…[cortado]`; remoção de `U+202E`, `U+200B` e `\u0000`; números, booleanos, chaves e estrutura preservados; listas e objetos aninhados) e `wrapUntrusted` (envelope com `conteudoNaoConfiavel`, `aviso`, `dados`). Verificar com `yarn --cwd packages/mcp test untrusted` falhando por o módulo não existir
- [ ] 1.4 `src/tools.spec.ts` e `src/server.spec.ts`: `list_products` e `get_product` devolvem o envelope com a descrição maliciosa só dentro de `dados`; `openWorldHint` é `true` nelas e `false` nas outras cinco; `get_metrics_overview` continua sem envelope; ajustar as asserções existentes que esperavam o JSON puro dessas duas ferramentas. Verificar com `yarn --cwd packages/mcp test tools server` falhando nos casos novos

## 2. Transporte e limites

- [ ] 2.1 `src/config.ts`: política de URL (`https:`, ou `http:` em `localhost`/`127.0.0.1`/`[::1]`; recusar `username`/`password`), mensagem citando `AFFILIATE_API_URL` e nunca o valor; ajustar o texto de ajuda para a nova regra. Verificar com `yarn --cwd packages/mcp test config` passando
- [ ] 2.2 `src/api-client.ts`: `redirect: 'error'` no `fetch`; leitura em fluxo com limite (`MAX_RESPONSE_BYTES = 2 * 1024 * 1024`, exportada), pré-checagem de `Content-Length`, cancelamento do fluxo, e a mesma leitura limitada em `readApiMessage`; mensagens em pt-BR sem corpo nem chave. Verificar com `yarn --cwd packages/mcp test api-client` passando
- [ ] 2.3 Conferir que a URL com credenciais não chega a `index.ts:23` (log) nem a mensagem de erro de conexão, e que `stdout` segue só com o protocolo. Verificar com `grep -rn "console\.\(log\|info\)\|process\.stdout" packages/mcp/src --include=*.ts | grep -v spec` vazio

## 3. Conteúdo de terceiros

- [ ] 3.1 Criar `src/untrusted.ts` com `MAX_TEXT_FIELD_CHARS = 1000`, `sanitizeUntrusted` e `wrapUntrusted` (design D1/D2). Verificar com `yarn --cwd packages/mcp test untrusted` passando
- [ ] 3.2 `src/tools.ts`: marcar `list_products` e `get_product` (`untrusted: true` em `ToolDefinition`), aplicar `wrapUntrusted(sanitizeUntrusted(...))` no resultado e acrescentar o aviso à `description`. `src/server.ts`: `openWorldHint: tool.untrusted === true`. Verificar com `yarn --cwd packages/mcp test tools server` passando
- [ ] 3.3 Rodar a suíte completa e o build. Verificar com `yarn --cwd packages/mcp test`, `yarn --cwd packages/mcp type-check` e `yarn --cwd packages/mcp build` em 0

## 4. README e verificação com cliente real

- [ ] 4.1 Conferir na documentação oficial do Claude Code a sintaxe de expansão `${VAR}` em `.mcp.json` (design D4). Verificar com o link ou o trecho citado no PR
- [ ] 4.2 `packages/mcp/README.md`: trocar o bloco `claude mcp add --env AFFILIATE_API_KEY=<sua-chave>` pelo exemplo de `.mcp.json` com `${AFFILIATE_API_KEY}`; explicar como definir a variável sem histórico (`read -rs AFFILIATE_API_KEY && export AFFILIATE_API_KEY`); documentar `https` obrigatório (exceto loopback), proibição de credenciais na URL, `redirect` não seguido, limite de 2 MiB, o envelope e o limite de 1000 caracteres; atualizar a seção "Limitações da v1". Verificar com `grep -n "AFFILIATE_API_KEY=" packages/mcp/README.md` vazio e `grep -n '${AFFILIATE_API_KEY}' packages/mcp/README.md` com ocorrência
- [ ] 4.3 **[HUMANO]** Com o backend no ar e uma chave de API de teste (nunca a de produção), registrar o MCP num cliente pelo `.mcp.json` do README, chamar `list_products` e `get_product` e conferir o envelope e o aviso; apontar `AFFILIATE_API_URL` para `http://api.exemplo.test` e conferir que o servidor encerra com a mensagem de `https`. Verificar com o comportamento observado registrado no PR (sem colar a chave)

## Workflow follow-up

`qa` valida os cenários da spec por testes Jest e leitura (o MCP não precisa de backend para os testes); `verifier` roda
`yarn --cwd packages/mcp test`, `type-check` e `build` de forma independente; `devops` confere que `mcp.yml` segue
válido (e, quando for versionado, entra na regra de SHA de `harden-github-actions`); abrir issue para paginar os
endpoints de links e métricas no backend (o `shortcut` de `tools.ts`); arquivar só após revisão humana
(`openspec archive`).
