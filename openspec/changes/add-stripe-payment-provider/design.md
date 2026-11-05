## Context

`PaymentsService` hoje tem o Mercado Pago embutido: `createCheckout` monta a preferência, `handleMercadoPagoWebhook`
verifica assinatura e chama `fetchRealPayment`. Precisamos acrescentar a Stripe sem tocar no comportamento do
Mercado Pago, seguindo o padrão já usado para marketplaces (`MarketplaceProvider` + `MarketplaceProviderRegistry`,
`packages/backend/src/modules/marketplace/`). A Stripe é estruturalmente diferente do Mercado Pago em dois pontos
que exigem decisão: (1) o shape do contrato comum, porque o Mercado Pago usa IDs numéricos e consulta a API para
saber o status real, e a Stripe usa Checkout Session + *payment intent* e manda o status pronto no evento assinado;
(2) a verificação de assinatura da Stripe exige o **corpo bruto** da requisição, enquanto o resto da aplicação usa o
body parser JSON padrão do Nest.

## Decisions

### Shape da interface `PaymentProvider`

```ts
interface CreateCheckoutParams {
  amount: number; // menor unidade monetária que o provider espera (ex.: centavos)
  currency: string; // ISO 4217, minúsculo; obrigatório — nunca default no código do provider
  description: string;
  externalReference: string; // convenção "<userId>:<planId>", igual à já usada pelo Mercado Pago
  successUrl: string;
  failureUrl: string;
}

interface CreateCheckoutResult {
  checkoutUrl: string;
}

interface NormalizedPaymentEvent {
  externalEventId: string; // chave de idempotência do WebhookEvent
  externalReference: string | null; // "<userId>:<planId>", se reconhecível
  paymentExternalReference: string; // id do Payment.externalReference (único)
  amount: number; // já na mesma unidade gravada em Payment.amount hoje (valor "de face", não centavos)
  status: 'CONFIRMED' | 'IGNORED'; // só dois estados: webhook não terminal vira IGNORED, sem gravar Payment
}

interface PaymentProvider {
  readonly name: 'mercadopago' | 'stripe';
  createCheckout(params: CreateCheckoutParams): Promise<CreateCheckoutResult>;
  parseWebhookEvent(raw: { rawBody: Buffer; headers: Record<string, string>; query: Record<string, string> }):
    Promise<NormalizedPaymentEvent>;
}
```

- **`amount`/`currency` são sempre parâmetros, nunca constantes no adaptador** (requisito do spec
  `payment-provider-interface`). O Mercado Pago é a única exceção documentada: ele recebe `currency` no parâmetro,
  mas a implementação atual ignora o valor e sempre usa `'BRL'` internamente, porque mudar isso reabriria uma
  decisão de produto não pedida aqui (issue #100 não decidiu multi-moeda para o Mercado Pago). Ou seja, o parâmetro
  existe na interface para todo provider; o Mercado Pago só não o usa, e isso é um comentário no código, não um
  requisito novo do spec.
- **`parseWebhookEvent` normaliza tanto o fluxo Mercado Pago (consulta a API) quanto o Stripe (evento já assinado
  traz o status)**: cada provider decide internamente como chegar no `NormalizedPaymentEvent`; `PaymentsService`
  passa a gravar `Payment`/`WebhookEvent`/`Subscription` a partir desse shape comum, uma única vez, para os dois
  provedores — eliminando duplicação do código de ativação de assinatura. Essa centralização é o único ponto onde
  `PaymentsService` muda de comportamento de código (não de comportamento observável): hoje
  `activateSubscriptionFromPayment` é privado e específico do Mercado Pago; passa a ser chamado por ambos a partir
  do shape normalizado. Alternativa rejeitada: duplicar a lógica de ativação dentro de `StripeProvider` — rejeitada
  porque duplicaria exatamente a lógica que `fix-payment-webhook-idempotency` está corrigindo no Mercado Pago,
  criando dois lugares para a mesma correção.
- **Resolução por nome explícito na requisição**, não por heurística de país/moeda: `CreateCheckoutDto.provider`
  (`'mercadopago' | 'stripe'`, default `'mercadopago'` para não quebrar chamadas existentes que não enviam o campo).
  Escolher automaticamente o provider por localização do usuário é decisão de produto fora de escopo (ver
  proposal.md).

### Corpo bruto para verificar assinatura da Stripe

- **Já existe suporte no projeto**: `main.ts` já cria a aplicação com `NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true })`
  especificamente para a verificação Ed25519 do Discord (`DiscordInteractionsController`/`discord-bot.controller.ts:44`,
  que usa `@RawBody() rawBody: Buffer | undefined`, um decorator próprio do projeto). **Nenhuma mudança em `main.ts`
  é necessária** — o webhook Stripe reaproveita exatamente o mesmo mecanismo: `@RawBody() rawBody: Buffer` no
  handler de `POST /payments/webhooks/stripe`, passado a `stripe.webhooks.constructEvent(rawBody, signature,
  secret)`. Isso também derruba a preocupação original de custo de memória do `rawBody` global: ele já está pago pelo
  sistema hoje, por causa do Discord.
- **Alternativa não necessária**: um middleware `express.raw()` escopado só à rota Stripe foi considerado e
  descartado por ser redundante — o mecanismo genérico já existe e já é usado para o mesmo propósito (verificar
  assinatura sobre bytes exatos) em outro módulo.

### Mapeamento de evento Stripe para `Payment`

- Evento de interesse: `checkout.session.completed` com `payment_status: 'paid'` (modo de teste). Outros eventos
  (`checkout.session.expired`, etc.) viram `NormalizedPaymentEvent.status = 'IGNORED'`: o webhook responde `200` sem
  gravar `Payment` nem `WebhookEvent`, igual ao tratamento de status não terminal do Mercado Pago.
- `externalEventId` do `WebhookEvent` = `event.id` da Stripe (já único e estável, ao contrário do Mercado Pago, que
  precisou da chave composta `"<id>:<status>"` por reenviar o mesmo id em status diferentes — a Stripe não tem esse
  problema porque cada mudança de estado gera um `event.id` novo).
- `Payment.externalReference` = `session.id` (ou `payment_intent` se preferível ter o id que também aparece no
  painel de pagamentos da Stripe — decisão de implementação, não architectural, fica para quem construir); deve ser
  único por `Payment.externalReference` (`@unique` no schema), então reentrega do mesmo evento usa `upsert` como o
  Mercado Pago já faz.
- `client_reference_id` da Checkout Session carrega `"<userId>:<planId>"` (mesma convenção do `external_reference`
  do Mercado Pago), setado no momento da criação do checkout.

## Risks / Trade-offs

- [Unificar a ativação de assinatura atrás de `NormalizedPaymentEvent` toca `payments.service.ts` ao mesmo tempo que
  `fix-payment-webhook-idempotency`] -> ambos os changes devem ser implementados com cuidado de merge; quem
  implementar por último rebase sobre o outro. Não é um risco de comportamento, é um risco de diff conflitante.
  Registrado em proposal.md.
- [Sem Stripe Billing/Subscriptions, a Checkout Session é um pagamento avulso — não há cobrança recorrente real do
  lado Stripe] -> aceito: issue #101 (modelagem de assinatura) está bloqueada e decide isso depois; por ora, o plano
  local expira em `startedAt + ciclo` como já acontece para o Mercado Pago hoje (que também não usa a API de
  Assinaturas/`preapproval`).
- [Reaproveitar `@RawBody()` do Discord para a Stripe] -> risco baixo: é o mesmo decorator já testado em produção
  para o mesmo propósito (verificação de assinatura sobre bytes exatos); nenhuma mudança em `main.ts`.
