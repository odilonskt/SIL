# Planos, assinaturas e pagamentos (BR-PAY)

Plano define o que o usuário pode fazer; assinatura liga o usuário a um plano por um período; pagamento ativa a
assinatura via webhook do provedor. Desconto de indicação: [REFERRALS.md](REFERRALS.md). Cupons de afiliado **não**
dão desconto no plano do SIL ([COUPONS.md](COUPONS.md)).

Código: `shared/plan-access/plan-access.service.ts` (fonte única de limites), `modules/automation/guards/plan-feature.guard.ts`,
`modules/payments/` (`payments.service.ts`, `providers/stripe.provider.ts`), `modules/api-keys/guards/api-key.guard.ts`. Modelos: `Subscription`,
`Plan`, `Payment`, `WebhookEvent` (`prisma/schema.prisma:311-366,432-439`). Seed: `prisma/seed.ts:23-140`.

> `CLAUDE.md` e a change `fix-payment-webhook-idempotency` citam `PlanAccessService.hasApiAccess`: o método **não
> existe**. Existe `hasAutomationAccess` (`plan-access.service.ts:72`), e o acesso à API é checado no próprio guard.

## Valores atuais do seed (decisão comercial, não confirmada)

Os números abaixo estão no código hoje. Este documento não os aprova: são **dúvida para decisão humana** (#100).

| Plano | Preço mensal / anual (centavos) | Links/mês | API | Automação | Req. API/mês | Publicações/mês | Equipe | IA/mês |
|---|---|---|---|---|---|---|---|---|
| FREE "Grátis" | 0 | 10 | não | não | — | ilimitado* | 1 | 10 |
| STARTER "Iniciante" | 1990 / 19900 | 100 | não | não | — | ilimitado* | 1 | 100 |
| PRO "Profissional" | 4990 / 49900 | ilimitado | sim | sim | 5000 | 500 | 1 | 100 |
| BUSINESS "Agência" | 12990 / 129900 | ilimitado | sim | sim | 50000 | 5000 | 5 | 100 |
| ENTERPRISE | 29900 / 299000 | ilimitado | sim | sim | ilimitado | ilimitado | 20 | 100 |
| GRUPOS_START "Start" | 4990 / — | ilimitado | não | sim | — | 500 | 1 | 100 |
| GRUPOS_PLUS "Plus" | 6990 / — | ilimitado | não | sim | — | 500 | 1 | 100 |
| GRUPOS_PRO "Pro" | 8990 / — | ilimitado | não | sim | — | 500 | 1 | 100 |
| GRUPOS_MASTER "Master" | 14990 / — | ilimitado | não | sim | — | 500 | 1 | 100 |

Planos `GRUPOS_*` (#688, 2026-11-30): preço e nº de grupos (`maxSocialConnections` 1/3/5/10) informados pelo dono; o **resto é provisório** (copiado do Profissional, `maxMonitors`/`maxMonitorSources` em 0) e aguarda decisão do dono. Só mensal. Stripe: produto `sil_grupos_<nível>`, Price avulso `sil_grupos_<nível>_monthly`.

\* Sem automação o usuário não publica (`PlanFeatureGuard`), exceto pelo bot do Telegram (BR-PUB-003). Templates e
assinaturas: ilimitados em todos (campos não definidos no seed). `maxTeamMembers` não é aplicado em lugar nenhum.

## Regras críticas (forma completa)

### BR-PAY-003 — Checkout: usuário e preço vêm do servidor

- **Domínio:** Pagamentos · **Tipo:** técnica (segurança) · **Status:** implementada · **Prioridade:** P0
- **Descrição:** o cliente escolhe só o plano (`planId`) e o provedor; usuário vem do JWT e o valor do banco, menos o
  desconto de indicação calculado no servidor.
- **Objetivo de negócio:** ninguém paga menos manipulando a requisição.
- **Ator:** usuário autenticado.
- **Pré-condições:** plano ativo; provedor configurado.
- **Validações obrigatórias:** `planId` UUID de plano ativo (senão 404); campo extra (`price`, `userId`) → 400;
  provedor sem variáveis de ambiente → 503; Stripe exige moeda ISO 4217 minúscula.
- **Fluxo esperado:** `POST /payments/checkout` → `priceInCents − desconto` → `externalReference = "userId:planId"` →
  sessão do Stripe (com prazo, `Payment.expiresAt`).
- **Fluxos alternativos:** sem `currency` cobra em BRL; o Mercado Pago foi removido (#100).
- **Restrições/exceções:** FREE (preço 0) não é barrado no checkout. **Stripe cobra o mesmo número de centavos em
  qualquer moeda escolhida pelo cliente** (4990 vira ¥ 4990 ou US$ 49,90): ver BR-PAY-010.
- **Impacto no banco:** nenhum até o webhook.
- **Impacto na API:** `POST /payments/checkout`; `GET /payments/plans` (público).
- **Evidência:** `payments/payments.controller.ts:37-40`; `payments.service.ts:121-160`; `dto/create-checkout.dto.ts:14-35`;
  `payment-provider.registry.ts:17-39`.
- **Cenários de teste:** existentes `payments.controller.spec.ts:47`; `create-checkout.dto.spec.ts:22-67`;
  `payments.referral.spec.ts:91,107`; `payment-provider.registry.spec.ts:15-46`. Falta: checkout do FREE → 400.

### BR-PAY-004 — Webhook só é aceito com assinatura válida do provedor

- **Domínio:** Pagamentos · **Tipo:** técnica (segurança) · **Status:** parcial · **Prioridade:** P0
- **Descrição:** notificação de pagamento só é processada se a assinatura do provedor confere; o status vem da API
  do provedor, nunca do corpo.
- **Objetivo de negócio:** impedir ativação de plano por webhook forjado.
- **Ator:** provedor (Stripe; o Mercado Pago foi removido, #100).
- **Validações obrigatórias:** Stripe: `stripe-signature` + corpo cru, `constructEvent` (tolerância padrão 300 s; fora
  dela, 401); sem segredo → 503.
- **Fluxos alternativos:** rotas públicas e fora dos dois throttlers.
- **Impacto no banco:** nenhum antes da validação.
- **Impacto na API:** `POST /payments/webhooks/stripe`.
- **Evidência:** `payments.controller.ts`; `providers/stripe.provider.ts`.
- **Cenários de teste:** existentes `payments.webhook-integrity.spec.ts` (assinatura e tolerância); `stripe.provider.spec.ts`.

### BR-PAY-005 — Webhook idempotente sem perder a aprovação posterior

- **Domínio:** Pagamentos · **Tipo:** técnica · **Status:** contraditória (bug) · **Prioridade:** P0 ·
  **Candidata a OpenSpec** (change `fix-payment-webhook-idempotency`, 0 de 10 tarefas no código)
- **Descrição:** a mesma notificação não é processada duas vezes, mas um pagamento que passa de `pending` para
  `approved` precisa ativar o plano.
- **Objetivo de negócio:** cliente que paga por Pix ou boleto recebe o plano.
- **Comportamento atual:** o caso descrito era do Mercado Pago, removido (#100). No Stripe o `WebhookEvent` é gravado
  antes dos efeitos, o claim é atômico (`updateMany`) e efeito e claim ficam na mesma transação; `Payment` já
  `CONFIRMED` é no-op (`payments.stripe-webhook.spec.ts`).
- **Fluxo esperado (desejado):** chave de idempotência `id:status`, gravada só para estado terminal, na mesma
  transação da ativação; `Payment` já `CONFIRMED` = no-op.
- **Impacto no banco:** `WebhookEvent.externalEventId` passa a carregar o status, ou nova coluna.
- **Impacto na API:** nenhuma rota nova.
- **Evidência:** `payments/payments.service.ts:58-80` (conferido).
- **Cenários de teste (faltam):** `pending` depois `approved` → plano ativo; `approved` repetido → 1 ativação; duas
  entregas concorrentes → 1 ativação e nenhum 500.

### BR-PAY-008 — Valor e moeda pagos conferem com o plano

- **Domínio:** Pagamentos · **Tipo:** técnica (antifraude) · **Status:** ausente · **Prioridade:** P0 ·
  **Candidata a OpenSpec**
- **Descrição:** a ativação compara valor e moeda recebidos com `priceInCents − desconto esperado` e a moeda do plano;
  divergência não ativa e gera `PAYMENT_AMOUNT_MISMATCH`.
- **Comportamento atual:** ativa o plano com qualquer valor. Valor menor só gera auditoria
  `REFERRAL_DISCOUNT_REUSED` e o plano é ativado mesmo assim. O Stripe confere valor e moeda do evento contra o `Payment` gravado no checkout.
- **Impacto no banco:** `Payment` não tem moeda nem `planId`; `amount` é `Float` (#225).
- **Evidência:** `payments.service.ts:209-256,268-307`; `referrals/referrals.service.ts:117-128`.
- **Cenários de teste (faltam):** valor pago menor sem indicação → plano não ativado e auditoria; moeda diferente →
  não ativado.

## Demais regras (forma compacta)

| ID | Nome | Status | Prior. | Regra / comportamento | Evidência | Testes |
|---|---|---|---|---|---|---|
| BR-PAY-001 | Assinatura válida | implementada | P0 | `status = ACTIVE` e (`expiresAt` nulo ou futuro), checado na hora da requisição; mês de cota começa no dia 1 UTC | `plan-access.service.ts:10-20` | `plan-access.service.spec.ts:65,194` |
| BR-PAY-002 | Primeira assinatura no cadastro | implementada | P1 | Cadastro (na confirmação do e-mail) e novo usuário OAuth recebem a primeira assinatura `ACTIVE`: o teste grátis da BR-PAY-022 quando ligado, senão FREE sem vencimento; não sobrescreve assinatura existente; sem plano no banco, nada é criado | `plan-access.service.ts` (`assignFreePlan`); `auth/auth.service.ts` | `plan-access.service.spec.ts` (`assignFreePlan`) |
| BR-PAY-006 | Cota de publicações | contraditória | P0 | Conta **todos** os `SalesPost` do mês (rascunho, cancelado e falho incluídos) e cria depois (não atômico). Doc anterior: "atômica e não conta rascunho" (#63). **Candidata a OpenSpec** | `plan-access.service.ts:172-198` | `plan-access.service.spec.ts:136-165` |
| BR-PAY-007 | Período da assinatura | parcial | P1 | Aprovação: `ACTIVE`, `expiresAt = agora + 30` (mensal) ou `+ 365` dias (anual). Renovar antes do fim **descarta os dias restantes** | `payments.service.ts:268-325` | `payments.service.spec.ts:193,227` (período não verificado) |
| BR-PAY-009 | Webhook do Stripe | parcial | P1 | Só `checkout.session.completed` com `paid` ativa; demais = 200 sem gravar; referência sem plano → auditoria `PAYMENT_UNMATCHED_REFERENCE`. Registra a conversão de indicação só para pagamento de plano em BRL (#100) | `payments.service.ts:169-266` | `payments.service.spec.ts:261-324` |
| BR-PAY-010 | Moeda e preço por moeda | contraditória | P0 | Stripe aceita qualquer moeda e cobra os mesmos centavos sem conversão; nada impede chave `live`. **Candidata a OpenSpec** | `dto/create-checkout.dto.ts:26-35`; `payments.service.ts:147-151`; `providers/stripe.provider.ts:127-132` | `create-checkout.dto.spec.ts:22-67` |
| BR-PAY-011 | Vencimento volta ao FREE | implementada | P1 | Assinatura `ACTIVE` vencida de plano não FREE (paga ou do teste grátis) volta ao FREE sem vencimento (#93), pelo mesmo caminho do estorno. Job `expire-subscriptions` a cada 5 min, agendado com ou sem Stripe; até ele rodar, a assinatura vencida não vale (BR-PAY-001) | `plan-access.service.ts` (`expireOverdueSubscriptions`); `payments.module.ts`; `payment-reconciliation.processor.ts` | `plan-access.service.spec.ts`; `payment-reconciliation.*.spec.ts`; `payments.module.spec.ts` |
| BR-PAY-012 | Estorno e chargeback | ausente | P1 | Só `approved` é tratado; `FAILED`/`REFUNDED` nunca são gravados; plano pago continua após estorno. **Candidata a OpenSpec** | `payments.service.ts:74` | sem teste |
| BR-PAY-013 | Pagamento sem plano correspondente | parcial | P1 | Stripe: auditoria `PAYMENT_UNMATCHED_REFERENCE` e evento `PROCESSED` (o caminho do Mercado Pago, que retornava em silêncio, foi removido, #100) | `payments.service.ts` (`applyStripeConfirmed`) | `payments.stripe-webhook.spec.ts` |
| BR-PAY-014 | Gate de automação | implementada | P0 | `hasAutomationAccess` = assinatura válida + `automaticModeEnabled`; `PlanFeatureGuard` em posts, conexões e TikTok Shop. Mensagem cita só "Profissional e Agência" (ENTERPRISE também passa) | `plan-access.service.ts:72-83`; `guards/plan-feature.guard.ts:13-19` | `plan-access.service.spec.ts:184-194` |
| BR-PAY-015 | Acesso à API por plano | parcial | P1 | Exige `ACTIVE` + `apiEnabled`, mas **ignora `expiresAt`** da assinatura (#75, #91); cota por chave, não por usuário, sem limite de chaves; mês em hora local. **Candidata a OpenSpec** | `api-keys/guards/api-key.guard.ts:45-96` (conferido) | `api-key.guard.subscription-expiry.qa.spec.ts:7` (`it.failing`) |
| BR-PAY-016 | Catálogo público | implementada | P3 | `GET /payments/plans` lista planos ativos com flags | `payments.controller.ts:26-30`; `payments.service.ts:23-36,85-91` | `payments.service.spec.ts:85` |
| BR-PAY-017 | Membros de equipe | ausente | P3 | `maxTeamMembers` no schema e seed, não aplicado (conta compartilhada é v3) | `prisma/schema.prisma:326-345` | — |
| BR-PAY-018 | Valor monetário exato | parcial | P2 | `Plan.priceInCents` é `Int`; `Payment.amount` é `Float` (#225) | `prisma/schema.prisma:351-366` | — |
| BR-PAY-019 | Upgrade, downgrade e cancelamento | parcial | P2 | Cancelar (decisão do dono, 2026-12-22): marca `cancelAtPeriodEnd`/`canceledAt`, acesso até `expiresAt`, sem reembolso; reativar antes do fim; nova compra, estorno e vencimento limpam. Pagamento é avulso, nada renova no provedor. Troca de plano com pró-rata não existe (#102) | `payments.service.ts` (`setCancelAtPeriodEnd`) | `payments/subscription-cancel.spec.ts` |
| BR-PAY-020 | Risco por IP no pagamento | ausente | P3 | `IP_SECURITY_IMPLEMENTATION.md:107-140` descreve; não existe serviço nem coluna de IP em `Payment` | `auth/examples/ip-validation-usage.example.ts` (exemplo morto) | — |
| BR-PAY-022 | Teste grátis do Profissional no cadastro | implementada (prazo provisório) | P1 | Com `SIGNUP_TRIAL_DAYS` > 0 (padrão 7), a conta nova entra no Profissional **mensal** até `agora + N dias`, com `provider = 'trial'` e sem pagamento. Um teste por conta (nunca sobrescreve assinatura). Sem o Profissional mensal ativo, entra no FREE. No vencimento volta ao FREE (BR-PAY-011). Pagar o mesmo plano durante o teste soma o período depois do fim do teste (BR-PAY-007). `GET /payments/me` devolve `trial: true` e a tela mostra "Teste grátis até" no lugar do preço. 0 desliga. Prazo de 7 dias pedido pelo time em 2026-12-19, enquanto o pagamento não funciona: **confirmar com o dono** | `plan-access.service.ts` (`assignFreePlan`, `signupTrial`); `payments.service.ts` (`getMySubscription`); `config/env.schema.ts` | `plan-access.service.spec.ts`; `payments.service.spec.ts`; `plan-bots-cards.test.tsx` |

### BR-PAY-021 — Compra do pacote de posts extras (#557)

- **Domínio:** Pagamentos · **Tipo:** negócio + técnica (segurança) · **Status:** parcial · **Prioridade:** P1
- **Descrição:** o usuário compra, por pagamento único na Stripe, um pacote de posts que vira saldo
  (`PublicationPackCredit`) gasto por `assertCanPublish` depois da cota do plano (BR-PUB-003).
- **Ofertas (decisão do dono):** `pack_250_12m` = 250 posts, validade de 12 meses, **R$ 59,00 (5900 centavos, BRL)**;
  `pack_250_1m` = 250 posts, validade de 1 mês (mesmo dia/hora do mês seguinte em UTC; 31/01 vira 28 ou 29/02), **preço
  NÃO definido pelo dono**: `priceInMinor: null`, o checkout responde 400 "Oferta indisponível". Quando o dono informar
  o valor, basta trocar o número em `payments/utils/publication-pack-offer.ts`. Moeda só BRL.
- **Fluxo:** `POST /payments/publication-pack/checkout` (autenticado, throttler global, `assertUserActive`) com corpo
  `{ offerId }` e nada mais (campo extra → 400). Quantidade, validade, valor e moeda são do servidor; usuário do token.
  Cria `Payment` PENDING (`kind = PUBLICATION_PACK`, `packQuantity`, `packOfferId`, IP de origem, `planId` nulo) e uma
  Checkout Session `mode: 'payment'` de valor avulso (sem Price de catálogo, sem desconto de indicação).
- **Webhook:** `checkout.session.completed`/`async_payment_succeeded` pago, mesma assinatura e mesmo `WebhookEvent`
  idempotente dos planos. Valor e moeda do evento são conferidos contra a linha gravada (divergência → FAILED +
  `PAYMENT_AMOUNT_MISMATCH`). Na MESMA transação que marca CONFIRMED, `grantPublicationPack` credita a quantidade e a
  validade da oferta gravada na linha (nunca metadado do evento), idempotente por `paymentId`. Não ativa nem troca
  assinatura, não roda lógica de plano.
- **Estorno e disputa:** `charge.refunded` total e `charge.dispute.created` marcam o pagamento REFUNDED e zeram o saldo
  RESTANTE (`revokePublicationPack`); o já gasto não volta. Estorno de pacote nunca rebaixa plano e estorno de plano
  nunca toca saldo; pagamento de pacote não conta como "renovação mais recente" do plano nem consome o desconto de
  indicação da primeira assinatura. **Disputa ganha (decisão do dono, 2026-11-16):** a revogação GUARDA o saldo
  zerado em `PublicationPackCredit.revokedQuantity` e a disputa ganha devolve só ele, uma vez (`restorePublicationPack`,
  compare-and-set), com o pagamento voltando a CONFIRMED e a auditoria `PUBLICATION_PACK_RESTORED`. O que o usuário
  já publicou antes da disputa não volta. Reentrega do evento não devolve de novo. Disputa ganha depois de um
  reembolso de verdade (sem `PAYMENT_CHARGED_BACK`) não restaura nada.
- **Quem pode comprar:** só plano com automação e limite mensal de publicações (`assertCanBuyPublicationPack`, 403
  caso contrário): sem isso o `assertCanPublish` recusa antes de olhar o saldo, ou nunca chega a ele (plano sem limite), e o
  usuário pagaria por um pacote que nunca seria gasto.
- **Indicação:** pacote não gera recompensa nem desconto de indicação (o Stripe só registra conversão de plano em BRL, BR-PAY-009).
- **Reconciliação:** `expirePending` (checkout vencido → EXPIRED) vale por status, inclusive para pacote; confirmação
  tardia ainda credita. Não existe reconciliação ativa da Stripe: confirmação perdida depende da reentrega do webhook.
- **Pendências do dono:** preço do pacote de 1 mês; Stripe Tax indisponível no país (a conta de teste não suporta; com
  Tax ligado o `amount_total` incluiria imposto e daria `PAYMENT_AMOUNT_MISMATCH`, o mesmo problema dos planos).
- **Impacto no banco:** `Payment.kind` (enum, padrão PLAN), `packQuantity`, `packOfferId` (migração
  `20261117000000_payment_kind_publication_pack`, expand-only).
- **Evidência:** `payments/payments.service.ts`; `payments/payments.controller.ts`; `dto/create-publication-pack-checkout.dto.ts`;
  `utils/publication-pack-offer.ts`; `shared/plan-access/publication-pack.ts`.
- **Cenários de teste:** `payments.publication-pack.spec.ts`; `publication-pack.spec.ts`; `payments.controller.spec.ts`;
  `referrals.service.spec.ts`; `payment-reconciliation.service.spec.ts`.

## Inconsistências

- `docs/SECURITY_ISSUES.md:221` marca "validação de assinatura do webhook" como pendente; está implementada.
- Change `add-stripe-payment-provider` tem 0 de 18 tarefas marcadas e está implementada.
- Change `plans-expose-feature-flags` tem 4 de 10 marcadas e está implementada.
- Início do mês: UTC em `PlanAccessService`, hora local em `api-key.guard.ts:82-84`.

## Riscos de negócio

1. **Pix e boleto não ativam o plano** (BR-PAY-005): perda direta de receita e chamado de suporte.
2. **Plano pago após estorno** (BR-PAY-012).
3. **Stripe cobra valor errado** em outra moeda (BR-PAY-010).
4. **API paga sem vencer** (BR-PAY-015).
5. Usuário pago vencido perde até o FREE (BR-PAY-011): churn e suporte.

## Dúvidas para decisão humana

- Preços, cotas e recursos por plano (tabela acima), inclusive IA 100 em todos os pagos e publicações ilimitadas em
  dados para FREE/STARTER.
- No vencimento: volta ao FREE, carência ou bloqueio total?
- Estorno/chargeback: rebaixa na hora para FREE?
- Moeda de cobrança do Stripe e preço por moeda; Stripe entra em produção?
- Renovação antecipada soma os dias restantes?
- Rascunho e post cancelado contam na cota de publicações?
- Cota da API por usuário ou por chave? Quantas chaves por usuário?
