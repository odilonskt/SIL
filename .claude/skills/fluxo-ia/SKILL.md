---
name: fluxo-ia
disable-model-invocation: true
description: Fluxo da área de IA (chamada a modelo, prompt, saneamento, cota, custo, evals). Chama tech-lead, spec-writer, ia, security, qa e verifier. Use com /fluxo-ia <tarefa ou issue>.
---

Roteador = sessão principal; regras de cap e veredito em `agent-flow`.

**Docs.** Antes de implementar, o agente da etapa lê a doc oficial na versão do projeto: skills ia-docs (ou `pesquisa-web` se não cobrirem). Lib nova ou atualizada: `dependencias` antes de instalar (veredito `BLOCKED` para tudo).

1. `tech-lead`: custo por chamada, cota por plano (`PlanAccessService`) e o que o modelo NÃO pode decidir.
2. `spec-writer` com cenários, incluindo entrada maliciosa.
3. `ia` implementa (prompt, saneamento da entrada, validador da saída, limite de token). Texto do modelo só vira post depois do validador.
4. Evals: acrescente casos em `packages/backend/src/modules/content/ai-content.eval.ts` e rode `verifier` com `yarn eval` (offline, sem token).
5. `security`: prompt injection, vazamento de chave, dado de usuário no prompt (LGPD).
6. `qa` nos critérios; `reviewer`; `pr-writer`.

O workflow `ai.yml` roda os evals e o Gemini revisa o PR no CI: não duplique isso aqui.
Cap: 2 rodadas dev-QA. Nada de commit, push ou deploy.
