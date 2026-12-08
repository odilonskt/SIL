---
name: fluxo-backend
disable-model-invocation: true
description: Fluxo da área backend (NestJS, Prisma, API). Chama os subagents em ordem - tech-lead, spec-writer, migrations, backend, qa, security, reviewer, pr-writer. Use com "fluxo backend" ou /fluxo-backend <tarefa ou issue>.
---

Você (sessão principal) é o roteador; subagents não chamam uns aos outros. Regras de cap, blocos de veredito e
rastreio estão em `agent-flow`; aqui só a ordem desta área. Passe contexto (critérios e bloco anterior), não conclusão.

**Docs.** Antes de implementar, o agente da etapa lê a doc oficial na versão do projeto: skills nestjs-docs, prisma-docs, bullmq-docs (ou `pesquisa-web` se não cobrirem). Lib nova ou atualizada: `dependencias` antes de instalar (veredito `BLOCKED` para tudo).

1. `tech-lead` se a tarefa passa de ~3 arquivos ou toca auth, planos, schema ou deploy. `PARAR`/`ADIAR`: pergunte ao usuário.
2. `spec-writer` se não existe `openspec/changes/<nome>/`. Mudança trivial: pule.
3. Mudou `schema.prisma`: `migrations` primeiro; passe nomes e ordem ao `backend`.
4. `backend` (ou `filas` para BullMQ, `email` para e-mail). Sem `READY FOR QA` = não terminou.
5. `qa` com os critérios. Obrigatório em auth, dados por usuário, chaves, API pública, migration e pagamento; texto/estilo/teste vai para `verifier`.
6. `security` só em auth, chaves, webhook, dado sensível ou pagamento (leitura independente; nunca audita o que escreveu).
7. `reviewer` com o nome da change e a base. `CHANGES` volta ao `destino` do achado.
8. `pr-writer`: mensagem e corpo do PR (`Refs #N`, Verificado / Não verificado). Nada de commit, push ou deploy: é do usuário.

Cap: 2 rodadas dev-QA; a terceira falha para e resume. Entregue: o que mudou, cobertura do QA, o que precisa de humano.
