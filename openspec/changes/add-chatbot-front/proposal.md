## Why

A Stella (front) precisa entregar o chat do dashboard do épico #686 / issue pai #854 (11 sub-issues: #879, #881, #883, #885, #887, #889, #891, #893, #903, #907, #908). A base (PR #952, janela em modo demo) já existe; o backend real (#943 contrato, #944 núcleo do agente, #946 histórico/SSE/cota) ainda não foi mergeado. Esta mudança separa o que já está feito do que falta e ordena o trabalho para o front funcionar em modo demo até o backend chegar.

## O que já existe (lido no código)

- `packages/frontend/src/lib/chat/`: `contract.ts` (zod espelhando `packages/backend/src/modules/chatbot/contract`, sem `userId`, BR-CHAT-003), `client.ts` (SSE com `parseSse`, `AbortSignal`, erro de cota e `Retry-After`), `reducer.ts`, `use-chat.ts`, `demo.ts` (`NEXT_PUBLIC_CHAT_MODE=demo`), `chat.test.ts` (já valida a fixture `conversation.fixture.json` do backend).
- `packages/frontend/src/components/chat/`: `chat-window.tsx`, `chat-launcher.tsx`, `chat-cards.tsx` (`StepTimeline`, `SourceCards`, `ActionCard`, `Feedback`), `trial-card.tsx`, `chat-window.test.tsx`.
- `docs/qa/chat-prints/` (10 prints: claro, escuro, 360px, erro, cartão de ação, teste único, poucas restantes, limite, 429).
- Contrato backend: 5 ferramentas (`pesquisar_produto`, `tendencias_mercado`, `gerar_anuncio`, `abrir_no_canvas`, `agendar_post`), eventos `text|tool|proposed_action|end|error`, 6 etapas de funil em `funnel-stage.ts`.

## What Changes

Por issue (FEITO = já no front em modo demo; FALTA = esta mudança):

- #879 contrato/tipos/fixture: FEITO tipos e fixture compartilhada. FALTA tipos do funil, duração dos passos e motivo do feedback; revisar o PR #943 do Sérgio.
- #881 conversa, streaming, cota: FEITO cliente SSE com cancelar, erro de cota/rede/limite. FALTA histórico e retomar (#946), cota e `source` no contrato real (hoje evento extra do cliente), troca do stub `CHAT_CONFIRM_URL`.
- #883 pesquisa/tendências com fonte: FEITO `SourceCards` básico. FALTA cartão com imagem, título, preço, loja, fonte e "Usar este produto".
- #885 janela de chat: FEITO janela, digitação, aria-live, tema escuro, 360px. FALTA histórico/retomar após recarregar, rótulo "Gerado por IA", RTL verificado, chaves nos 7 idiomas (conferir namespace `Chat` em `messages/*.json`; a busca por `"chat"` minúsculo deu 0).
- #887 ações: FEITO `ActionCard` Confirmar/Cancelar no demo. FALTA Desfazer, resumo legível dos params, estado de resultado e endpoint real de confirmar (BR-CHAT-004).
- #889 funil: FALTA tudo (contagem por etapa, lista, próximo passo, vazio explicativo; BR-CHAT-005).
- #891 testes/isolamento/cota: FEITO testes da janela e prints de cota. FALTA teste de teclado/leitor de tela, isolamento entre usuários (trocar de sessão limpa o estado), fluxo manual com prints no PR.
- #893 roteiro "Divulgar": FALTA tudo (roteiro editável, destinos com prévia, Enviar agora, Agendar, Cancelar, resultado por destino, salvar como modelo).
- #903 linha do tempo: FEITO `StepTimeline` básico. FALTA duração, erro com "tentar de novo", detalhe recolhível com fonte, anúncio `aria-live` sem repetir por trecho.
- #907 atalhos/primeira conversa: FALTA tela inicial com cartões dos roteiros, "passo X de N", sair/voltar, estado sem acesso.
- #908 feedback/aviso de IA: FEITO botões `Feedback` (up/down, demo). FALTA motivo opcional, aviso "Gerado por IA, confira antes de divulgar", frase de privacidade do texto livre, endpoint real (#911).

Fora de escopo: backend, valores de cota/plano (BR-CHAT-008 aberta, decisão do dono), canvas, WhatsApp/bots em si (só o cartão), abrir issue, commit.

## Regras

BR-CHAT-001..008 (`docs/business-rules/CHATBOT.md`); BR-CHAT-007 e CLAUDE.md: o chat nunca promete venda nem comissão, só números reais e rótulo "Exemplo" onde for ilustrativo. Catálogo atualizado no mesmo PR de cada tarefa que mude regra.

## Capabilities

- New: `chatbot-front`.

## Impact

`packages/frontend/src/components/chat`, `packages/frontend/src/lib/chat`, `packages/frontend/messages/*.json` (7 idiomas), `docs/business-rules/CHATBOT.md`. Sem migração e sem env novo (usa `NEXT_PUBLIC_CHAT_MODE=demo` existente). Dependências: backend #943/#944/#946 (abertos), #911 (feedback), #906 (roteiros), #909 (núcleo).
