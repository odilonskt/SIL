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
- **Decidido pelo dono:** DOIS pacotes de **250 posts**, escolhidos na compra, com validade contada a partir da
  compra: **12 meses (`pack_250_12m`, R$ 59,00 = 5900 centavos, único valor aprovado)** e **1 mês (`pack_250_1m`)**.
  **Pendência do dono: o PREÇO do pacote de 1 mês não foi definido**; no código é `priceInMinor: null` e o checkout
  o recusa como "oferta indisponível" até o valor ser informado (basta trocar o número em
  `payments/utils/publication-pack-offer.ts`). `PackValidity` = `months1` | `months12`; não há mais `endOfMonth`
  nem `EXTRA_PACK_VALIDITY`.
- **Em duas etapas.** Etapa 1 (feita): modelo `PublicationPackCredit`, crédito idempotente por `paymentId`, consumo
  atômico em `assertCanPublish` e saldo na tela de Bots. Etapa 2 (pendente, **por agente Stripe + QA + segurança**, é
  fluxo de pagamento): Checkout de pagamento único do pacote, crédito no webhook confirmado, estorno e disputa
  revogando o saldo (`revokePublicationPack`) e reconciliação. `Payment` é centrado em plano (`planId`): precisa de um
  tipo de produto ou referência do pacote, sem quebrar a reconciliação existente. O Price do pacote (250 posts, R$ 59)
  só é criado no Stripe de teste na etapa 2. Stripe Tax indisponível no país (registrado em 2026-11-16).
