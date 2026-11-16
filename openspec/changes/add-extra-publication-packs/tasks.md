# Tasks

Executor: `backend`, `stripe` (modo teste apenas), depois `frontend`. Etapa 1 feita (itens 1.x). Etapa 2 (itens 2.x) vai por agente Stripe + QA + segurança.

## 1. Saldo e cota
- [x] 1.1 Testes (falhando) de `assertCanPublish` com saldo: usa cota, depois saldo, depois recusa.
- [x] 1.2 Migração nova (expand-only) do saldo; consumo atômico (sem saldo negativo sob concorrência).

## 2. Compra
- [ ] 2.1 Price do pacote no Stripe de teste: **dispensado nesta etapa**. O checkout usa valor avulso do servidor (sem
  Price de catálogo); criar o Price só se o dono quiser o catálogo. Preço do pacote de 1 mês: **pendente do dono**.
- [x] 2.2 Checkout de pagamento único (`POST /payments/publication-pack/checkout`, só `offerId`) e crédito idempotente
  no webhook (mesma transação da confirmação), com duas ofertas (12 m, R$ 59; 1 m, sem preço: recusada).
- [x] 2.3 Estorno e disputa aberta revogam o saldo restante; disputa ganha devolve só o saldo guardado na
  revogação (`revokedQuantity`, auditoria `PUBLICATION_PACK_RESTORED`); estorno de plano x pacote isolados (`Payment.kind`).
- [x] 2.4 Reconciliação: `expirePending` é por status (vale para pacote); a reconciliação do Mercado Pago não trata
  pacote (só Stripe). Não há reconciliação ativa da Stripe: confirmação perdida depende da reentrega do webhook.

## 3. Tela
- [ ] 3.1 Mostrar saldo extra e botão de compra em `/bots` quando a cota se esgota.
- [ ] 3.2 Atualizar BR-PUB-003 e `SUBSCRIPTIONS_AND_PAYMENTS.md`.
