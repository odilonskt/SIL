# Tasks

Executor: `backend`, depois `frontend` (log). Spec primeiro; nada disto muda valor comercial.

## 1. Consulta com cache curto
- [ ] 1.1 Teste (falhando) do serviço de conferência: esgotado, preço igual, preço fora da tolerância, sem dados,
      erro de rede/429/timeout (falha aberta).
- [ ] 1.2 Serviço `ProductCheckService` no módulo marketplace usando `validateProductUrl`, com cache curto por URL
      (reaproveitar `marketplace-preview-cache.ts`) e sem Awin além do que #552 permite.

## 2. Dispatch
- [ ] 2.1 Chamar a conferência em `SalesPostsService.dispatch` por alvo, antes do publisher, com mensagens fixas.
- [ ] 2.2 Registrar "não conferido" sem gravar corpo de resposta de terceiros.

- [ ] 2.3 Revalidar o cupom no `dispatch` com `coupon-validity.ts`; teste: rascunho aprovado após o vencimento. Decisão
      do dono (recusar ou publicar sem a linha do cupom) antes de implementar.

## 3. Tela e regras
- [ ] 3.1 Mostrar o motivo no log da tela de Bots.
- [ ] 3.2 Nova regra BR-PUB em `SOCIAL_CHANNELS.md` e nota em `MARKETPLACES.md`, e decisão do dono sobre cota e tolerância.
