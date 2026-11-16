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
- **Decidido pelo dono em 2026-11-16:** pacote de **250 posts por R$ 59**. Validade: o dono marcou "ambos"
  (acumular 12 meses e expirar no fim do mês), o que se contradiz; a base aceita as duas (`PackValidity`:
  `months12` e `endOfMonth`) e o padrão é `months12` (recomendado). **A confirmar:** qual vale na compra.
- **Em duas etapas.** Etapa 1 (feita): modelo `PublicationPackCredit`, crédito idempotente por `paymentId`, consumo
  atômico em `assertCanPublish` e saldo na tela de Bots. Etapa 2 (pendente, **por agente Stripe + QA + segurança**, é
  fluxo de pagamento): Checkout de pagamento único do pacote, crédito no webhook confirmado, estorno e disputa
  revogando o saldo (`revokePublicationPack`) e reconciliação. `Payment` é centrado em plano (`planId`): precisa de um
  tipo de produto ou referência do pacote, sem quebrar a reconciliação existente. O Price do pacote (250 posts, R$ 59)
  só é criado no Stripe de teste na etapa 2. Stripe Tax indisponível no país (registrado em 2026-11-16).
