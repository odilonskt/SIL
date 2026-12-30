# Agente do chat: onde está cada peça

Base: `packages/backend/src/modules/chatbot/`. Regras de negócio: [`business-rules/CHATBOT.md`](business-rules/CHATBOT.md).

| Peça | Arquivo | Em uma frase |
|---|---|---|
| System prompt | [`agent/chat-system-prompt.ts`](../packages/backend/src/modules/chatbot/agent/chat-system-prompt.ts) | Versionado, trata resultado de ferramenta como dado e proíbe promessa de venda. |
| Loop do agente | [`agent/chat-agent.ts`](../packages/backend/src/modules/chatbot/agent/chat-agent.ts) | Tetos de passos, tempo, tokens e custo, com falha fechada. |
| Ferramentas | [`contract/chat-tools.ts`](../packages/backend/src/modules/chatbot/contract/chat-tools.ts) · [`tools/`](../packages/backend/src/modules/chatbot/tools/) | Schema `.strict()` sem `userId`; ação real (`agendar_post`) só vira proposta que a pessoa confirma. |
| Evals | [`agent/chat-agent.eval.ts`](../packages/backend/src/modules/chatbot/agent/chat-agent.eval.ts) | Um caso por ferramenta, injection e parada por limite, com respostas roteirizadas (`yarn eval`, roda no CI). |
