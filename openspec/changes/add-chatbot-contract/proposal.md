## Por quê

O chatbot de afiliados (épico #686, v2 / Pós-MVP) precisa de um contrato fechado entre backend (Sérgio) e frontend
(Stella) antes de qualquer tela ou agente (#854). Sem ele, cada lado inventa o formato da mensagem, dos eventos de
streaming, das ferramentas e das etapas do funil, e o modelo de linguagem ganha superfície aberta (parâmetro livre,
`userId` vindo do cliente). Esta change entrega só o contrato e a spec que o prova; é a parte back (#878).

## O que muda

- Novo diretório `packages/backend/src/modules/chatbot/contract/` com schemas Zod 4 `.strict()`: mensagem, eventos de
  stream, ferramentas (allowlist, parâmetros, nível de efeito) e etapas do funil com a fonte de cada uma, mais uma
  fixture de conversa (`fixtures/conversation.fixture.json`) que o frontend (#879) também usa.
- DTO de entrada `dto/send-chat-message.dto.ts` (class-validator): o cliente envia só `text` e `conversationId`
  opcional; papel, fontes e data são do servidor.
- Docs: `docs/business-rules/CHATBOT.md` e seção "Chatbot" no catálogo (BR-CHAT-001 a 008).
- Fora de escopo: chamada a LLM, loop/registro de agente (#909), controller e SSE (#855), persistência, mudança em
  `schema.prisma`, env nova, ligação no `AppModule`, valores de cota (BR-CHAT-008 fica "aberta", decisão do dono),
  ferramentas `status_funil`, `montar_roteiro`, `enviar_aos_bots` (#859/#906/#861; o contrato permite acrescentá-las
  sem mudar a forma), a etapa `arte_criada` ter fonte (#849).

## Capabilities

### New Capabilities
- `chatbot-contract`: formato da mensagem, eventos de streaming, ferramentas e etapas do funil do chatbot.

### Modified Capabilities
- Nenhuma.

## Impact

- Código novo só em `packages/backend/src/modules/chatbot/contract/` (nada importa ainda).
- `docs/business-rules/CHATBOT.md` (novo) e `BUSINESS_RULES_CATALOG.md` (seção e contagem).
- Sem migração, sem env, sem dependência nova (Zod e class-validator já existem no backend).
