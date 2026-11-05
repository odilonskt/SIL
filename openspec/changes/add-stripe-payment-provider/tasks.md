Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz); a partir do WSL use `cmd.exe /c "cd /d <caminho> && yarn ..."`.
Nenhum segredo, chave real da Stripe/Mercado Pago ou id real de pagamento entra em teste, log ou PR: use chaves
`sk_test_*`/fixtures sintéticas. Rodar `yarn --cwd packages/backend prisma:generate` só é necessário se este change
acabar precisando de schema novo — não deveria (sem migration prevista).

## 1. Interface `PaymentProvider` e registro (backend)

- [ ] 1.1 Escrever `payment-provider.registry.spec.ts`: resolve por nome com um provedor registrado; lança erro
      claro para nome não registrado; lança erro no `onModuleInit` quando dois providers declaram o mesmo
      `name`. Verificar com `yarn --cwd packages/backend test --testPathPattern=payment-provider.registry` falhando
      por as classes ainda não existirem
- [ ] 1.2 Criar `interfaces/payment-provider.interface.ts` (`PaymentProvider`, `CreateCheckoutParams`,
      `CreateCheckoutResult`, `NormalizedPaymentEvent`, shape definido em `design.md`), `payment-provider.tokens.ts`
      (token de injeção `PAYMENT_PROVIDERS`, mesmo padrão de `MARKETPLACE_PROVIDERS`) e
      `payment-provider.registry.ts` (`OnModuleInit`, mapa por `name`, erro de conflito e de nome ausente — mesma
      estrutura de `MarketplaceProviderRegistry`). Verificar com
      `yarn --cwd packages/backend test --testPathPattern=payment-provider.registry && yarn --cwd packages/backend type-check`

## 2. Extrair `MercadoPagoProvider` sem mudar comportamento (backend)

- [ ] 2.1 Antes de mexer no código, rodar a suíte atual de pagamentos e guardar o resultado como baseline (não
      altera nada ainda). Verificar com `yarn --cwd packages/backend test --testPathPattern=payments` passando
- [ ] 2.2 Escrever/mover para `providers/mercadopago.provider.spec.ts` os testes que hoje cobrem `createPreference`
      e `fetchRealPayment` em `payments.service.spec.ts` (mesmas asserções de campos enviados: `items`,
      `external_reference`, `back_urls`, `expires`, datas, `auto_return`, `notification_url`, `currency_id: 'BRL'`
      fixo), apontando para a classe `MercadoPagoProvider` que ainda não existe. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=mercadopago.provider` falhando por a classe não existir
- [ ] 2.3 Criar `providers/mercadopago.provider.ts` implementando `PaymentProvider` com o código movido de
      `payments.service.ts` (`createPreference`, `fetchRealPayment`, chamada a `verifyMercadoPagoSignature`),
      preservando cada campo e URL exatamente como estão hoje; `payments.service.ts` passa a chamar o provider via
      `PaymentProviderRegistry` em vez de `fetch` direto. Não mudar `payments.controller.ts` nesta tarefa (a rota
      `/payments/webhooks/mercadopago` continua igual). Verificar com
      `yarn --cwd packages/backend test --testPathPattern="payments|mercadopago" && yarn --cwd packages/backend type-check`
- [ ] 2.4 Rodar a suíte completa do módulo de pagamentos e comparar com o baseline de 2.1: nenhum teste que passava
      antes pode falhar agora (extração não deve mudar comportamento). Se algum cenário do spec
      `payment-provider-interface` ("Checkout do Mercado Pago depois da extração", "Webhook do Mercado Pago depois
      da extração") não estiver coberto por um teste existente, acrescentar o teste que falta antes de seguir.
      Verificar com `yarn --cwd packages/backend test --testPathPattern=payments`

## 3. `StripeProvider` em modo de teste (backend)

- [ ] 3.1 Adicionar a dependência `stripe` (SDK oficial) ao `package.json` do backend. Verificar com
      `yarn --cwd packages/backend type-check` (import resolvendo)
- [ ] 3.2 Em `src/config/env.schema.ts`, acrescentar `STRIPE_SECRET_KEY: z.string().optional()` e
      `STRIPE_WEBHOOK_SECRET: z.string().optional()`, seguindo exatamente o padrão de `MERCADOPAGO_ACCESS_TOKEN`/
      `MERCADOPAGO_WEBHOOK_SECRET`; documentar as duas em `.env.example` e `docs/ENVIRONMENT_VARIABLES.md`.
      Verificar com `yarn --cwd packages/backend test --testPathPattern=env.schema` (ou o spec que valida o schema,
      se existir) e a aplicação subindo sem as duas variáveis definidas
- [ ] 3.3 Escrever `providers/stripe.provider.spec.ts` cobrindo os cenários do spec `stripe-checkout`: cria
      Checkout Session com `amount`/`currency` recebidos (nunca uma moeda fixa no código do provider), chamando o
      SDK Stripe com um dublê (sem rede real); `503` quando `STRIPE_SECRET_KEY` ausente;
      `parseWebhookEvent` verifica assinatura com `stripe.webhooks.constructEvent` sobre um dublê do SDK, recusando
      quando a verificação lança; `checkout.session.completed` com `payment_status: 'paid'` normaliza para
      `NormalizedPaymentEvent` com `status: 'CONFIRMED'`; outros eventos (ex.: `checkout.session.expired`) normalizam
      para `status: 'IGNORED'`; `client_reference_id` fora do formato `"<userId>:<planId>"` é tratado sem lançar.
      Verificar com `yarn --cwd packages/backend test --testPathPattern=stripe.provider` falhando por a classe não
      existir
- [ ] 3.4 Implementar `providers/stripe.provider.ts`: `createCheckout` monta uma Checkout Session
      (`mode: 'payment'`, um `line_item` com `price_data.currency`/`unit_amount`/`product_data.name` vindos dos
      parâmetros, `client_reference_id` no formato `"<userId>:<planId>"`, `success_url`/`cancel_url`); devolve
      `checkoutUrl` a partir de `session.url`. `parseWebhookEvent` chama `stripe.webhooks.constructEvent` com o
      `rawBody`/assinatura recebidos e normaliza o evento conforme 3.3. `503 ServiceUnavailableException` quando
      `STRIPE_SECRET_KEY` (checkout) ou `STRIPE_WEBHOOK_SECRET` (webhook) não configurados, `401
      UnauthorizedException` para assinatura inválida — mesmo padrão de exceções já usado pelo
      `MercadoPagoProvider`. Registrar a classe em `payment-provider.tokens.ts`/módulo. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=stripe.provider && yarn --cwd packages/backend type-check`

## 4. Orquestração comum e endpoints (backend)

- [ ] 4.1 Escrever em `payments.service.spec.ts` os cenários de orquestração a partir de `NormalizedPaymentEvent`
      comuns aos dois provedores: evento `CONFIRMED` grava `Payment` (`provider` correto, `externalReference`
      único, `status: 'CONFIRMED'`) e ativa `Subscription`; evento `IGNORED` não grava nada; `externalEventId`
      repetido responde `duplicate: true` sem segundo efeito (idempotência por `WebhookEvent`, igual ao Mercado
      Pago); referência fora do formato `"<userId>:<planId>"` ou plano inexistente não ativa nada mas responde
      sucesso. Verificar com `yarn --cwd packages/backend test --testPathPattern=payments.service` falhando pelos
      cenários novos
- [ ] 4.2 Em `payments.service.ts`, extrair a gravação de `Payment`/`WebhookEvent`/ativação de `Subscription` para
      um método único que recebe `NormalizedPaymentEvent` e o nome do provider, chamado tanto pelo fluxo Mercado
      Pago quanto pelo novo fluxo Stripe (ver `design.md`); `handleMercadoPagoWebhook` passa a produzir um
      `NormalizedPaymentEvent` a partir do que já fazia (sem mudar o comportamento coberto pela seção 2); novo
      `handleStripeWebhook(rawBody, signature)` resolve `StripeProvider` pelo registro, chama `parseWebhookEvent` e
      o mesmo método de gravação. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=payments.service && yarn --cwd packages/backend type-check`
- [ ] 4.3 Em `dto/create-checkout.dto.ts`, acrescentar `provider?: 'mercadopago' | 'stripe'` (default
      `'mercadopago'` quando ausente, para não quebrar chamadas existentes) e `currency?: string` (obrigatório só
      quando `provider === 'stripe'`, validado como ISO 4217 de 3 letras minúsculas). Escrever o teste de validação
      do DTO antes (checkout Stripe sem `currency` é rejeitado com `400`). Verificar com
      `yarn --cwd packages/backend test --testPathPattern=create-checkout.dto`
- [ ] 4.4 Em `payments.controller.ts`, resolver o provider no `createCheckout` a partir de `dto.provider` e
      acrescentar `POST /payments/webhooks/stripe` (`@Public()`, `@SkipThrottle({ default: true, 'api-key': true
      })` com o mesmo comentário de justificativa adaptado para Stripe, `@RawBody() rawBody: Buffer`,
      `@Headers('stripe-signature')`). Verificar com
      `yarn --cwd packages/backend test --testPathPattern=payments.controller && yarn --cwd packages/backend type-check`
- [ ] 4.5 Registrar `MercadoPagoProvider` e `StripeProvider` em `payments.module.ts` sob o token
      `PAYMENT_PROVIDERS`. Verificar com `yarn --cwd packages/backend test --testPathPattern=payments` (suíte
      inteira do módulo)

## 5. Fechamento (backend)

- [ ] 5.1 Rodar a suíte inteira, tipos e lint sem `--fix`. Verificar com
      `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check`
- [ ] 5.2 Prova de ponta a ponta em modo de teste: criar checkout Stripe com uma chave `sk_test_*` real (ambiente de
      teste, nunca produção), completar o pagamento com um cartão de teste da Stripe, disparar o webhook (CLI
      `stripe listen`/`stripe trigger` ou painel de teste) e confirmar que `Payment`/`Subscription` ficam como o
      Mercado Pago já deixa hoje para um pagamento aprovado. Repetir o mesmo evento manualmente para confirmar a
      idempotência. Verificar com a captura da sequência de eventos (chaves/ids ofuscados) anexada ao PR
- [ ] 5.3 Rodar `security-review` sobre o diff completo (foco: verificação de assinatura Stripe acontece antes de
      qualquer leitura de banco; segredo ausente nunca cai em comportamento permissivo; nenhum segredo/chave real
      aparece em log, teste ou PR; o Mercado Pago não perdeu nenhuma validação que tinha). Verificar com o relatório
      sem achado de severidade média ou alta em aberto

## Workflow follow-up

Por `docs/WORKFLOW.md`, mudanças em `payments` são sensíveis: `qa` deve repetir 5.2 de forma independente e testar
reentrega manual do webhook Stripe pelo painel de teste, e `security-review` (5.3) não pode ser pulado nem reduzido
a uma revisão informal — isso vale mesmo este change ficando inteiramente em modo de teste da Stripe, porque já
expõe um endpoint público novo e ativa assinatura de verdade no banco local. Antes de seguir para qualquer uso além
deste scaffolding (conta Stripe real, moeda decidida, imposto, trial, carência, reembolso), abrir change própria a
partir da decisão correspondente na issue #100. Resolver a sobreposição de diff com `fix-payment-webhook-idempotency`
(ver `proposal.md`) antes de mesclar qualquer um dos dois. Arquivar esta change só depois da revisão
(`openspec archive`).
