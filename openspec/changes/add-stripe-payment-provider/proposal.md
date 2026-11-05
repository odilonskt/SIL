## Why

A issue #100 é a decisão do dono sobre provedores de pagamento para público global. No comentário desta sessão ele
confirmou, para a parte que já pode ser construída agora, a opção B da issue: manter o Mercado Pago como está para o
Brasil e adicionar o Stripe para o resto do mundo atrás de uma interface `PaymentProvider`, isolando código
específico de cada provedor. As demais perguntas da issue (moeda a cobrar, quem responde por imposto, trial, dias de
carência, política de reembolso) continuam **sem decisão** — este change não as responde nem as pressupõe.

Hoje só existe um provedor, acoplado diretamente ao `PaymentsService`: constante `PROVIDER = 'mercadopago'`
(`packages/backend/src/modules/payments/payments.service.ts:32`), chamadas diretas a `api.mercadopago.com` em
`createPreference` (`:196-214`) e `fetchRealPayment` (`:216-235`), moeda fixa `currency_id: 'BRL'` no checkout
(`:177`), e verificação de assinatura específica do Mercado Pago em
`payments/utils/verify-mercadopago-signature.ts`. `Payment` (`prisma/schema.prisma:347-362`) já é agnóstico de
provedor (`provider: String`, `externalReference` único, `amount: Float`, `status: PaymentStatus`), e
`payments.controller.ts` já expõe `POST /payments/checkout` e `POST /payments/webhooks/mercadopago`
(`@Public`, `@SkipThrottle({ default: true, 'api-key': true })`, segurança pela verificação de assinatura, não por
rate limit). Não existe hoje nenhuma variável `STRIPE_*` em `env.schema.ts` nem dependência do SDK da Stripe.

O padrão de "interface + registro, um adaptador por integração, sem *if* especial no módulo" já existe no repositório
para marketplaces (`MarketplaceProvider` + `MarketplaceProviderRegistry`,
`packages/backend/src/modules/marketplace/`, documentado no `CLAUDE.md` do backend) — este change aplica o mesmo
padrão a pagamentos.

## What Changes

- **Interface `PaymentProvider`** que `MercadoPagoProvider` e `StripeProvider` implementam, com um registro
  (`PaymentProviderRegistry`) que resolve pelo nome do provedor recebido na requisição de checkout — mesmo padrão de
  `MarketplaceProviderRegistry` (conflito de registro e provedor ausente falham cedo, no boot ou na resolução, nunca
  silenciosamente).
- **Comportamento do Mercado Pago não muda**: a lógica de `createPreference`, `fetchRealPayment` e
  `verifyMercadoPagoSignature` é movida para dentro de `MercadoPagoProvider` sem alterar parâmetros enviados à API,
  URLs geradas, formato de `external_reference` ou o endpoint `POST /payments/webhooks/mercadopago`. É um requisito
  deste change que a extração preserve o comportamento (ver cenário correspondente no spec).
- **Novo `StripeProvider`**, em modo de teste apenas (chaves `sk_test_*`): cria uma Stripe Checkout Session e
  verifica a assinatura de webhook (`Stripe-Signature`) com o SDK oficial da Stripe. Sem conta de produção da
  Stripe — tudo roda contra chaves de teste que o dono vai fornecer.
- **Moeda e valor como parâmetros, nunca constantes no adaptador.** Como a moeda a cobrar não foi decidida (issue
  #100 em aberto), `StripeProvider.createCheckout` recebe `amount` e `currency` como argumentos da chamada; o
  endpoint de checkout passa a exigir `currency` explicitamente quando `provider: "stripe"` (sem valor padrão
  inventado) e usa `plan.priceInCents` como o valor numérico a cobrar nessa moeda, sem nenhuma conversão cambial —
  ou seja, o valor é o mesmo número de centavos já cadastrado no plano, só que agora pode ser rotulado com a moeda
  que quem chama o endpoint informar. Isso é propositalmente uma limitação registrada (ver Fora de escopo), não uma
  decisão de preço por moeda.
- **Novo endpoint de webhook** `POST /payments/webhooks/stripe` (`@Public`, isento de rate limit pelo mesmo motivo
  do Mercado Pago — IPs compartilhados entre lojistas Stripe — a segurança vem da verificação de assinatura), que
  processa eventos de teste da Stripe (`checkout.session.completed`) e grava um `Payment` no mesmo formato que o
  Mercado Pago já produz (`provider: 'stripe'`, `externalReference` = id da sessão/*payment intent*, `amount`,
  `status: 'CONFIRMED'`), com idempotência por `WebhookEvent` (`provider: 'stripe'`, `externalEventId` = id do
  evento Stripe), igual ao que o Mercado Pago já faz.
- **Novas variáveis de ambiente opcionais** em `env.schema.ts`, seguindo o padrão de `MERCADOPAGO_ACCESS_TOKEN` /
  `MERCADOPAGO_WEBHOOK_SECRET`: `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET`, ambas `z.string().optional()`. Sem
  elas configuradas, a aplicação sobe normalmente e o checkout com `provider: "stripe"` responde
  `503 Service Unavailable` (mesmo padrão do Mercado Pago em `createCheckout`/`fetchRealPayment` hoje), nunca falha
  no boot.

### Fora de escopo (explícito, por não haver decisão do dono ainda)

- **Moeda(s) de cobrança e preço por moeda.** Este change não decide em que moeda cobrar nem converte
  `priceInCents`; apenas aceita a moeda como parâmetro por requisição (ver acima). Decisão de produto fica para a
  issue #100/#109.
- **Imposto (VAT/sales tax)** e quem responde por ele. Não implementado; a Stripe Checkout Session é criada sem
  nenhuma configuração de imposto automático.
- **Trial, dias de carência/dunning, política de reembolso e estorno.** Nenhum desses é implementado ou presumido.
- **Modelagem de assinatura/recorrência** (issue #101, bloqueada) — este change não cria assinatura recorrente na
  Stripe (sem Stripe Billing/Subscriptions), só *Checkout Session* avulsa que ativa o mesmo `Subscription` local que
  o Mercado Pago já ativa (mesma lógica de `startedAt`/`expiresAt` por ciclo, sem renovação automática do lado
  Stripe).
- Inadimplência (issue #103), MRR/analytics admin por plano (issue #109), `Plan.enabledPlatforms` (issue #307),
  migração de assinantes atuais do Mercado Pago, alteração do schema `Payment`/`Plan` (sem migration neste change),
  obtenção de credenciais de produção da Stripe.
- **Registro avançado de webhook e reconciliação (issue #105)**: esta change só reaproveita a idempotência simples
  já existente (`WebhookEvent` por `provider` + `externalEventId`, igual ao Mercado Pago) para o webhook Stripe.
  `status`/`attempts`/`lastError` em `WebhookEvent`, reprocessamento por ADMIN e o job de reconciliação diária
  continuam fora de escopo e pertencem à issue #105 — que, aliás, já previa a janela de replay "definida por
  provedor dentro da interface `PaymentProvider`" como parte da issue #101; como a interface está sendo criada aqui
  (antes da modelagem de assinatura de #101, que segue bloqueada), a implementação futura de #105 deve referenciar
  este change para o shape de `PaymentProvider`, não #101.
- Seleção automática de provedor por país/localidade do usuário no frontend — o provedor é escolhido explicitamente
  por quem chama o endpoint (campo na requisição), não inferido.

## Capabilities

### New Capabilities
- `payment-provider-interface`: contrato comum que qualquer provedor de pagamento (Mercado Pago, Stripe) implementa,
  resolvido por um registro único, sem alterar o comportamento do Mercado Pago já existente.
- `stripe-checkout`: checkout em modo de teste via Stripe Checkout Session e processamento idempotente do webhook
  Stripe, produzindo um `Payment` no mesmo formato que o Mercado Pago já produz.

### Modified Capabilities
(nenhuma — `openspec/specs/` ainda não tem capability de pagamentos; a change `fix-payment-webhook-idempotency`,
ainda não aplicada/arquivada, também vai criar uma capability nova, `mercadopago-webhook-processing`, sobre o mesmo
arquivo `payments.service.ts`. Ver nota de sobreposição em Impact.)

## Impact

- **Arquivos**: `packages/backend/src/modules/payments/` — novo diretório `providers/` com
  `interfaces/payment-provider.interface.ts`, `payment-provider.registry.ts`,
  `providers/mercadopago.provider.ts` (lógica extraída de `payments.service.ts`), `providers/stripe.provider.ts`
  (novo), `payment-provider.tokens.ts`; `payments.service.ts` passa a orquestrar via o registro em vez de chamar
  `fetch` diretamente; `payments.controller.ts` ganha a rota de webhook da Stripe; `dto/create-checkout.dto.ts` ganha
  `provider` e `currency` (condicional); `payments.module.ts` registra os dois providers.
- **Dependência nova**: SDK oficial `stripe` (npm) para construir a Checkout Session e verificar
  `Stripe-Signature` com `stripe.webhooks.constructEvent`.
- **Config**: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` novas em `env.schema.ts` e `.env.example`
  (opcionais/`undefined`-seguras); documentar em `docs/ENVIRONMENT_VARIABLES.md`.
- **Corpo cru para verificação de assinatura**: a verificação de webhook da Stripe exige o corpo bruto (bytes), não
  o JSON já parseado — decisão de como obtê-lo sem quebrar o parsing global em `design.md`.
- **Sem migration**: `Payment`/`Plan` não mudam de schema.
- **Sensível (auth/pagamentos)**: por `docs/WORKFLOW.md`, mudanças em `payments` exigem QA e revisão do agente
  `security` antes de ir além deste escopo de scaffolding em modo de teste — isto é, a sessão/dev agent **não pode
  pular** QA nem `security-review` quando este change avançar para uso real (mesmo em modo de teste da Stripe, por
  envolver webhook público e ativação de assinatura). Registrado também em `tasks.md`.
- **Sobreposição com `fix-payment-webhook-idempotency`** (change ainda não aplicada): ambas tocam
  `payments.service.ts`. A extração do `MercadoPagoProvider` feita aqui deve preservar qualquer comportamento que
  aquela change já tiver corrigido até o momento da implementação (idempotência por `<id>:<status>`, validação de
  valor/moeda, revogação em `refunded`/`charged_back`), não reintroduzir o comportamento antigo. A ordem de aplicação
  entre os dois changes é decisão de quem orquestra a implementação, não deste spec.
