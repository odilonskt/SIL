## Why

Quando o usuário esgota a cota mensal de publicações (`Plan.maxPublicationsPerMonth`), hoje o post é recusado com 403 e
só resta mudar de plano. O dono decidiu em 2026-11-16 oferecer **pacote pré-pago** de posts extras, comprado avulso no
Stripe, que soma à cota do mês. Sem fatura surpresa e simples de testar.

## What Changes

- Novo saldo de publicações extras por usuário, com origem (compra Stripe), quantidade, restante e validade.
- `assertCanPublish` passa a considerar cota do plano + saldo extra: usa primeiro a cota do plano e depois o saldo.
- Compra por Stripe Checkout de pagamento único (modo teste primeiro), com crédito do saldo no webhook de pagamento
  confirmado, idempotente por evento (a reconciliação de webhooks já existe).
- Tela de Bots mostra cota do plano, saldo extra e botão de comprar pacote quando a cota se esgota.

## Capabilities

### New Capabilities
- `extra-publication-packs`: saldo extra de publicações comprado em pacote e consumido depois da cota do plano.

### Modified Capabilities
- Cota de publicações em `PlanAccessService.assertCanPublish` e `getPublicationUsage`.

## Impact

- Tabela nova (migração expand-only), `payments` (Checkout e webhook), `plan-access.service.ts`, tela de Bots.
- **Em aberto, bloqueia a implementação, decisão do dono:** tamanho do pacote (quantos posts), preço, moeda e validade
  do saldo (expira no fim do mês ou acumula). O preço não é inventado aqui: vira Price do Stripe com `lookup_key`
  só depois que o dono definir. Stripe Tax indisponível no país (registrado em 2026-11-16).
