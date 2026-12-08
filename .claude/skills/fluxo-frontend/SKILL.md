---
name: fluxo-frontend
disable-model-invocation: true
description: Fluxo da área frontend (Next.js, UI, UX, SEO). Chama os subagents em ordem - spec-writer, frontend ou nextjs/ui/ux/seo, ui-auditor, qa, reviewer, pr-writer. Use com "fluxo frontend" ou /fluxo-frontend <tarefa ou issue>.
---

Roteador = sessão principal; regras de cap e veredito em `agent-flow`.

**Docs.** Antes de implementar, o agente da etapa lê a doc oficial na versão do projeto: skills nextjs-docs, tailwind-docs, next-intl-docs, a11y-docs (ou `pesquisa-web` se não cobrirem). Lib nova ou atualizada: `dependencias` antes de instalar (veredito `BLOCKED` para tudo).

1. `tech-lead` se mexe em mais de ~3 arquivos ou em fluxo de cobrança/login. `spec-writer` se não há change e a mudança muda comportamento.
2. Implementação, um por tarefa: `frontend` (rota, componente, estado, API), `nextjs` (Server/Client, cache, proxy, Server Actions),
   `ui` (layout, espaçamento, responsivo), `ux` (fluxo, formulário, erro, formato pt-BR), `seo` (páginas públicas).
   Sem `READY FOR QA` = não terminou.
3. `ui-auditor` (leitura) antes de abrir PR: espaçamento, responsivo, a11y, validação, motion, erro.
4. `qa` com os critérios, no navegador. Mudança só de texto/estilo: `verifier` (type-check, testes, build).
5. `security` se tocou em cookie, token, redirect, HTML vindo de usuário ou chave.
6. `reviewer`; `CHANGES` volta ao `destino`.
7. `pr-writer`: corpo do PR com capturas antes/depois e Verificado / Não verificado (o `pr-validation` exige imagem em PR de interface).

Cap: 2 rodadas dev-QA. Nada de commit, push ou deploy.
