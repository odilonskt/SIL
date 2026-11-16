# Tasks

Executor: `backend`, `stripe` (modo teste apenas), depois `frontend`. Etapa 1 feita (itens 1.x). Etapa 2 (itens 2.x) vai por agente Stripe + QA + segurança.

## 1. Saldo e cota
- [x] 1.1 Testes (falhando) de `assertCanPublish` com saldo: usa cota, depois saldo, depois recusa.
- [x] 1.2 Migração nova (expand-only) do saldo; consumo atômico (sem saldo negativo sob concorrência).

## 2. Compra
- [ ] 2.1 Criar o Price do pacote no Stripe de teste (`lookup_key`) com os valores do dono.
- [ ] 2.2 Checkout de pagamento único e crédito idempotente no webhook (reaproveitar reconciliação).

## 3. Tela
- [ ] 3.1 Mostrar saldo extra e botão de compra em `/bots` quando a cota se esgota.
- [ ] 3.2 Atualizar BR-PUB-003 e `SUBSCRIPTIONS_AND_PAYMENTS.md`.
