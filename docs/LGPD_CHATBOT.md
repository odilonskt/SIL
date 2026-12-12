# LGPD do chat com o assistente

> **Rascunho técnico para revisão de advogado. Não é parecer jurídico.** Descreve o que o código faz com as conversas do
> chat (BR-CHAT-010 a 013, issue #880, change `add-chatbot-conversation-streaming`). Base legal, prazo e texto de aviso
> são do dono e do advogado; nada abaixo os decide.

## 1. Registro do tratamento

| Item | Situação |
|---|---|
| Finalidade | Responder ao usuário autenticado sobre o uso do SIL e executar ações pedidas por ele no chat |
| Base legal (art. 7º) | **Em aberto, decisão do dono e do advogado** (candidatas: execução de contrato, inc. V; legítimo interesse, inc. IX) |
| Titular | O usuário do SIL que escreve no chat |
| Dados | Texto das mensagens do usuário e das respostas, título da conversa (até 80 caracteres), fontes citadas, tokens e custo estimado, `userId`, datas |
| Onde | Tabelas `ChatConversation` e `ChatMessage`, sempre lidas com `where: { userId }`; conversa de outro usuário responde 404 |
| Operador / terceiro | Google (Gemini), que recebe o texto do chat para gerar a resposta. Transferência internacional: **decisão do dono e do advogado** (art. 33) |
| Retenção | `CHAT_RETENTION_DAYS` (padrão 90, **a confirmar pelo dono**), contado por `lastMessageAt`; job diário do `DataRetentionService` apaga a conversa e as mensagens em lotes |
| Exclusão pelo titular | O usuário pode excluir uma conversa (rota do `ChatbotService`, ainda por construir). Ao apagar o `User`, `ChatConversation` e `ChatMessage` saem por `onDelete: Cascade` |
| Logs | Só `userId`, `conversationId`, contagens, `code` e `promptVersion`; nunca texto, prompt, resposta ou chave (BR-CHAT-013). A purga registra só contagens |

## 2. Lacunas conhecidas (no SIL hoje)

- **Não existe fluxo de exclusão de conta** no backend (nenhuma rota apaga `User`); a cascata do chat só vale quando ele existir.
- **Não existe exportação dos dados do titular** (art. 18, II e V). Quando for criada, deve incluir `ChatConversation` e `ChatMessage` do usuário.
- O aviso de que o texto do chat vai ao Gemini e a política de privacidade (`/privacy`) ainda não citam o chat.

## 3. Perguntas ao dono e ao advogado

1. Base legal do chat e do envio ao Gemini; é preciso consentimento específico?
2. Prazo de retenção (90 dias serve?) e se o titular pode pedir antes a exclusão de todo o histórico.
3. Transferência internacional ao Google: mecanismo do art. 33 e cláusulas do contrato de operador.
4. Texto do aviso no chat e em `/privacy`; contato do controlador e do encarregado.
5. O usuário pode digitar dados de terceiros no chat: o aviso deve orientar a não fazê-lo?
