# Chatbot de afiliados: contrato (BR-CHAT)

Contrato do chat, das ferramentas e das etapas do funil (v2 / Pós-MVP, épico #686, #854, back #878). Só contrato:
sem chamada a LLM, sem persistência. Change: `openspec/changes/add-chatbot-contract/`.

Código: `modules/chatbot/contract/` (contrato implementado; sem runtime até #909/#855). Conteúdo e IA: [CONTENT.md](CONTENT.md).

## Regras

| ID | Regra | Status |
|---|---|---|
| BR-CHAT-001 | Mensagem tem `role` (usuário ou assistente), `text` com limite técnico de tamanho, `sources` e `createdAt`; o cliente envia só `text` e `conversationId`. | parcial |
| BR-CHAT-002 | Só ferramentas da allowlist, cada uma com schema estrito; desconhecida ou parâmetro fora do schema é recusado. | parcial |
| BR-CHAT-003 | `userId` vem só da sessão, nunca do cliente nem do modelo; nenhum parâmetro de ferramenta o declara. | parcial |
| BR-CHAT-004 | Efeitos `read`, `propose`, `act`; `act` só cria uma ação pendente, a confirmação é do usuário (#886). | parcial |
| BR-CHAT-005 | Etapas do funil derivadas de dado existente (`AffiliateLink`, `AiGeneration`, `SalesPost`, `SalesPostTarget`, `AffiliateLinkClick`), sem tabela paralela; `arte_criada` sem fonte até #849. | parcial |
| BR-CHAT-006 | Eventos de stream fechados (trecho, ferramenta, ação proposta, fim, erro); erro sem stack. | parcial |
| BR-CHAT-007 | O chat não promete venda nem comissão (herda BR-CONT-001). | parcial |
| BR-CHAT-008 | Cota de chat e de ações por plano. **Aberta:** valor é decisão do dono, não definido. | aberta |
