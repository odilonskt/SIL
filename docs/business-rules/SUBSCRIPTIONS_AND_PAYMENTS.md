# Planos, assinaturas e pagamentos (BR-PAY)

Plano define o que o usuário pode fazer; assinatura liga o usuário a um plano por um período; pagamento ativa a
assinatura via webhook do provedor. Desconto de indicação: [REFERRALS.md](REFERRALS.md). Cupons de afiliado **não**
dão desconto no plano do SIL ([COUPONS.md](COUPONS.md)).

Código: `shared/plan-access/plan-access.service.ts` (fonte única de limites), `modules/automation/guards/plan-feature.guard.ts`,
`modules/payments/` (`application/payments.service.ts`, `infrastructure/mercadopago.provider.ts`; detalhe em [PAYMENTS.md](../PAYMENTS.md)), `modules/api-keys/guards/api-key.guard.ts`. Modelos: `Subscription`,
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

Planos `GRUPOS_*` (#688, 2026-11-30): preço e nº de grupos (`maxSocialConnections` 1/3/5/10) informados pelo dono; **2026-12-31 (dono):** Pro e Master incluem bots prontos (5 e 10 ativos) e o Master inclui o monitor de grupos (1 monitor, 5 fontes), com **quantidades provisórias**; há anual com 30% de desconto. O resto segue provisório (copiado do Profissional).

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
  provedor sem variáveis de ambiente → 503; só BRL (`currency` diferente → 400).
- **Fluxo esperado:** `POST /payments/checkout` → `PlanPrice` BRL − desconto → `Payment` PENDING (1 h de prazo) →
  preferência do Checkout Pro com `external_reference = Payment.id`.
- **Fluxos alternativos:** provedor recusa a preferência → `Payment` FAILED.
- **Restrições/exceções:** plano sem preço positivo em BRL (inclusive FREE) → 400.
- **Impacto no banco:** `Payment` PENDING.
- **Impacto na API:** `POST /payments/checkout`; `GET /payments/plans` (público).
- **Evidência:** `presentation/payments.controller.ts`; `application/payments.service.ts`;
  `presentation/dto/create-checkout.dto.ts`; `application/payment-provider.registry.ts`.
- **Cenários de teste:** `payments.controller.spec.ts`; `create-checkout.dto.spec.ts`; `payments.service.spec.ts`;
  `payments.referral.spec.ts`; `mercadopago.provider.spec.ts`.

### BR-PAY-004 — Webhook só é aceito com assinatura válida do provedor

- **Domínio:** Pagamentos · **Tipo:** técnica (segurança) · **Status:** implementada · **Prioridade:** P0
- **Descrição:** notificação de pagamento só é processada se a assinatura do provedor confere; o status vem da API
  do provedor, nunca do corpo.
- **Objetivo de negócio:** impedir ativação de plano por webhook forjado.
- **Ator:** provedor (Mercado Pago).
- **Validações obrigatórias:** `x-signature` (HMAC sobre `data.id`, `x-request-id`, `ts`) em tempo constante, `ts`
  dentro de 24 h; senão 401. Sem segredo → 503. Corpo acima de 64 KB → 413.
- **Fluxos alternativos:** rota pública e fora dos dois throttlers. 10 assinaturas inválidas na hora → alerta.
- **Impacto no banco:** nenhum antes da validação.
- **Impacto na API:** `POST /payments/webhooks/mercadopago`.
- **Evidência:** `presentation/payments.controller.ts`; `infrastructure/mercadopago.provider.ts`,
  `infrastructure/mercadopago-signature.ts`.
- **Cenários de teste:** `payments.webhook-integrity.spec.ts`; `mercadopago.provider.spec.ts`.

### BR-PAY-005 — Webhook idempotente sem perder a aprovação posterior

- **Domínio:** Pagamentos · **Tipo:** técnica · **Status:** implementada · **Prioridade:** P0
- **Descrição:** a mesma notificação não é processada duas vezes, mas um pagamento que passa de `pending` para
  `approved` precisa ativar o plano.
- **Objetivo de negócio:** cliente que paga por Pix ou boleto recebe o plano.
- **Fluxo:** `pending` não grava nada; os demais usam a chave `id:status:status_detail`, com claim atômico e efeitos
  na mesma transação, sob trava por pagamento; `Payment` já `CONFIRMED` é no-op. Aprovação depois de `EXPIRED` ou
  `FAILED` confirma; segundo aprovado no mesmo checkout é cobrança em dobro (auditoria e alerta).
- **Impacto no banco:** `WebhookEvent`.
- **Impacto na API:** nenhuma rota nova.
- **Evidência:** `application/payments.service.ts` (`processEvent`, `applyEvent`).
- **Cenários de teste:** `payments.webhook.spec.ts`.

### BR-PAY-008 — Valor e moeda pagos conferem com o plano

- **Domínio:** Pagamentos · **Tipo:** técnica (antifraude) · **Status:** implementada · **Prioridade:** P0
- **Descrição:** a ativação compara valor e moeda recebidos com o `Payment` gravado no checkout (preço do servidor já
  com o desconto); divergência não ativa, marca `FAILED`, audita `PAYMENT_AMOUNT_MISMATCH` e alerta.
- **Evidência:** `application/payments.service.ts` (`applyConfirmed`).
- **Cenários de teste:** `payments.webhook-integrity.spec.ts`.

## Demais regras (forma compacta)

| ID | Nome | Status | Prior. | Regra / comportamento | Evidência | Testes |
|---|---|---|---|---|---|---|
| BR-PAY-001 | Assinatura válida | implementada | P0 | `status = ACTIVE` e (`expiresAt` nulo ou futuro), checado na hora da requisição; mês de cota começa no dia 1 UTC | `plan-access.service.ts:10-20` | `plan-access.service.spec.ts:65,194` |
| BR-PAY-002 | Primeira assinatura no cadastro | implementada | P1 | Cadastro (na confirmação do e-mail) e novo usuário OAuth recebem a primeira assinatura `ACTIVE`: o teste grátis da BR-PAY-022 quando ligado, senão FREE sem vencimento; não sobrescreve assinatura existente; sem plano no banco, nada é criado | `plan-access.service.ts` (`assignFreePlan`); `auth/auth.service.ts` | `plan-access.service.spec.ts` (`assignFreePlan`) |
| BR-PAY-006 | Cota de publicações | contraditória | P0 | Conta **todos** os `SalesPost` do mês (rascunho, cancelado e falho incluídos) e cria depois (não atômico). Doc anterior: "atômica e não conta rascunho" (#63). **Candidata a OpenSpec** | `plan-access.service.ts:172-198` | `plan-access.service.spec.ts:136-165` |
| BR-PAY-007 | Período da assinatura | parcial | P1 | Aprovação: `ACTIVE`, `expiresAt = início + 30` (mensal) ou `+ 365` dias (anual). Renovar o mesmo plano antes do fim soma ao vencimento atual (#93, #101) | `domain/payment-rules.ts` (`renewalPeriod`) | `renewal-expiry.spec.ts` |
| BR-PAY-009 | Webhook do Mercado Pago | implementada | P1 | Só `approved` ativa; `pending` não grava; referência sem checkout → `PAYMENT_UNMATCHED_REFERENCE` e alerta. Conversão de indicação só para pagamento de plano em BRL (#100) | `application/payments.service.ts` | `payments.webhook.spec.ts` |
| BR-PAY-010 | Moeda | implementada | P0 | Só BRL, do `PlanPrice`; outra moeda → 400. Linhas USD/EUR ficam no banco sem uso | `presentation/dto/create-checkout.dto.ts` | `create-checkout.dto.spec.ts` |
| BR-PAY-011 | Vencimento volta ao FREE | implementada | P1 | Assinatura `ACTIVE` vencida de plano não FREE (paga ou do teste grátis) volta ao FREE sem vencimento (#93), pelo mesmo caminho do estorno. Job `expire-subscriptions` a cada 5 min, agendado com ou sem Mercado Pago; até ele rodar, a assinatura vencida não vale (BR-PAY-001) | `plan-access.service.ts` (`expireOverdueSubscriptions`); `payments.module.ts`; `payment-reconciliation.processor.ts` | `plan-access.service.spec.ts`; `payment-reconciliation.*.spec.ts`; `payments.module.spec.ts` |
| BR-PAY-012 | Estorno e chargeback | implementada | P1 | Reembolso total ou contestação aberta: `REFUNDED` e revoga (não se há pagamento de plano mais recente ou outro plano); contestação ganha restaura; reembolso parcial só audita | `application/payments.service.ts` (`applyReversed`, `applyRestored`) | `payments.webhook.spec.ts` |
| BR-PAY-013 | Pagamento sem plano correspondente | implementada | P1 | Auditoria `PAYMENT_UNMATCHED_REFERENCE`, evento `PROCESSED` e alerta em `PAYMENT_ALERT_EMAIL` | `application/payments.service.ts` (`applyEvent`) | `payments.webhook-integrity.spec.ts` |
| BR-PAY-014 | Gate de automação | implementada | P0 | `hasAutomationAccess` = assinatura válida + `automaticModeEnabled`; `PlanFeatureGuard` em posts, conexões e TikTok Shop. Mensagem cita só "Profissional e Agência" (ENTERPRISE também passa) | `plan-access.service.ts:72-83`; `guards/plan-feature.guard.ts:13-19` | `plan-access.service.spec.ts:184-194` |
| BR-PAY-015 | Acesso à API por plano | parcial | P1 | Exige `ACTIVE` + `apiEnabled`, mas **ignora `expiresAt`** da assinatura (#75, #91); cota por chave, não por usuário, sem limite de chaves; mês em hora local. **Candidata a OpenSpec** | `api-keys/guards/api-key.guard.ts:45-96` (conferido) | `api-key.guard.subscription-expiry.qa.spec.ts:7` (`it.failing`) |
| BR-PAY-016 | Catálogo público | implementada | P3 | `GET /payments/plans` lista planos ativos com flags | `payments.controller.ts:26-30`; `payments.service.ts:23-36,85-91` | `payments.service.spec.ts:85` |
| BR-PAY-017 | Membros de equipe | ausente | P3 | `maxTeamMembers` no schema e seed, não aplicado (conta compartilhada é v3) | `prisma/schema.prisma:326-345` | — |
| BR-PAY-018 | Valor monetário exato | parcial | P2 | `Plan.priceInCents` é `Int`; `Payment.amount` é `Float` (#225) | `prisma/schema.prisma:351-366` | — |
| BR-PAY-019 | Upgrade, downgrade e cancelamento | parcial | P2 | Cancelar (decisão do dono, 2026-12-22): marca `cancelAtPeriodEnd`/`canceledAt`, acesso até `expiresAt`, sem reembolso; reativar antes do fim; nova compra, estorno e vencimento limpam. Pagamento é avulso, nada renova no provedor. Troca de plano com pró-rata não existe (#102) | `payments.service.ts` (`setCancelAtPeriodEnd`) | `payments/subscription-cancel.spec.ts` |
| BR-PAY-020 | Risco por IP no pagamento | ausente | P3 | `IP_SECURITY_IMPLEMENTATION.md:107-140` descreve; não existe serviço nem coluna de IP em `Payment` | `auth/examples/ip-validation-usage.example.ts` (exemplo morto) | — |
| BR-PAY-022 | Teste grátis do Profissional no cadastro | implementada (prazo provisório) | P1 | Com `SIGNUP_TRIAL_DAYS` > 0 (padrão 7), a conta nova entra no Profissional **mensal** até `agora + N dias`, com `provider = 'trial'` e sem pagamento. Um teste por conta (nunca sobrescreve assinatura). Sem o Profissional mensal ativo, entra no FREE. No vencimento volta ao FREE (BR-PAY-011). Pagar o mesmo plano durante o teste soma o período depois do fim do teste (BR-PAY-007). `GET /payments/me` devolve `trial: true` e a tela mostra "Teste grátis até" no lugar do preço. 0 desliga. Prazo de 7 dias pedido pelo time em 2026-12-19, enquanto o pagamento não funciona: **confirmar com o dono** | `plan-access.service.ts` (`assignFreePlan`, `signupTrial`); `payments.service.ts` (`getMySubscription`); `config/env.schema.ts` | `plan-access.service.spec.ts`; `payments.service.spec.ts`; `plan-bots-cards.test.tsx` |
| BR-PAY-023 | Funil de vendas | implementada | P3 | `POST /payments/funnel` (público, anônimo) soma contador diário no Redis; `GET /payments/admin/funnel?days=1..90` (só ADMIN) junta os contadores aos `Payment` de plano e pacote por status. Nenhum dado pessoal | `domain/sales-funnel.ts`; `application/sales-funnel.service.ts`; `presentation/sales-funnel.controller.ts` | `sales-funnel.controller.spec.ts` |

### BR-PAY-021 — Compra do pacote de posts extras (#557)

- **Domínio:** Pagamentos · **Tipo:** negócio + técnica (segurança) · **Status:** parcial · **Prioridade:** P1
- **Descrição:** o usuário compra, por pagamento único no Mercado Pago, um pacote de posts que vira saldo
  (`PublicationPackCredit`) gasto por `assertCanPublish` depois da cota do plano (BR-PUB-003).
- **Ofertas (decisão do dono):** `pack_250_12m` = 250 posts, validade de 12 meses, **R$ 59,00 (5900 centavos, BRL)**;
  `pack_250_1m` = 250 posts, validade de 1 mês (mesmo dia/hora do mês seguinte em UTC; 31/01 vira 28 ou 29/02), **preço
  NÃO definido pelo dono**: `priceInMinor: null`, o checkout responde 400 "Oferta indisponível". Quando o dono informar
  o valor, basta trocar o número em `payments/domain/publication-pack-offer.ts`. Moeda só BRL.
- **Fluxo:** `POST /payments/publication-pack/checkout` (autenticado, throttler global, `assertUserActive`) com corpo
  `{ offerId }` e nada mais (campo extra → 400). Quantidade, validade, valor e moeda são do servidor; usuário do token.
  Cria `Payment` PENDING (`kind = PUBLICATION_PACK`, `packQuantity`, `packOfferId`, IP de origem, `planId` nulo) e uma
  preferência do Checkout Pro (sem desconto de indicação).
- **Webhook:** pagamento `approved`, mesma assinatura e mesmo `WebhookEvent` idempotente dos planos. Valor e moeda do evento são conferidos contra a linha gravada (divergência → FAILED +
  `PAYMENT_AMOUNT_MISMATCH`). Na MESMA transação que marca CONFIRMED, `grantPublicationPack` credita a quantidade e a
  validade da oferta gravada na linha (nunca metadado do evento), idempotente por `paymentId`. Não ativa nem troca
  assinatura, não roda lógica de plano.
- **Estorno e disputa:** `refunded` e `charged_back` marcam o pagamento REFUNDED e zeram o saldo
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
- **Indicação:** pacote não gera recompensa nem desconto de indicação (só plano registra conversão, BR-PAY-009).
- **Reconciliação:** antes de expirar, o job `expire-pending` procura o pagamento aprovado no Mercado Pago; confirmação
  tardia ainda credita.
- **Pendências do dono:** preço do pacote de 1 mês.
- **Impacto no banco:** `Payment.kind` (enum, padrão PLAN), `packQuantity`, `packOfferId` (migração
  `20261117000000_payment_kind_publication_pack`, expand-only).
- **Evidência:** `application/payments.service.ts`; `presentation/payments.controller.ts`;
  `presentation/dto/create-publication-pack-checkout.dto.ts`; `domain/publication-pack-offer.ts`;
  `shared/plan-access/publication-pack.ts`.
- **Cenários de teste:** `payments.publication-pack.spec.ts`; `publication-pack.spec.ts`; `payments.controller.spec.ts`;
  `referrals.service.spec.ts`; `payment-reconciliation.service.spec.ts`.

## Inconsistências

- `docs/SECURITY_ISSUES.md:221` marca "validação de assinatura do webhook" como pendente; está implementada.
- Change `add-stripe-payment-provider` tem 0 de 18 tarefas marcadas e está implementada.
- Change `plans-expose-feature-flags` tem 4 de 10 marcadas e está implementada.
- Início do mês: UTC em `PlanAccessService`, hora local em `api-key.guard.ts:82-84`.

## Riscos de negócio

1. **Integração com o Mercado Pago ainda não exercitada de verdade** (só respostas simuladas): fazer uma compra real
   antes de divulgar.
2. **Venda só em BRL** (BR-PAY-010): comprador de fora depende de cartão que o Mercado Pago aceite.
3. **API paga sem vencer** (BR-PAY-015).
4. Usuário pago vencido perde até o FREE (BR-PAY-011): churn e suporte.

## Dúvidas para decisão humana

- Preços, cotas e recursos por plano (tabela acima), inclusive IA 100 em todos os pagos e publicações ilimitadas em
  dados para FREE/STARTER.
- No vencimento: volta ao FREE, carência ou bloqueio total?
- Venda em outra moeda ou por outro provedor: quando e qual?
- Estorno/chargeback: rebaixa na hora para FREE? Hoje sim. Com renovações empilhadas, reembolsar a mais recente tira
  também o período anterior pago (e reembolsar a mais antiga não tira nada): remover só o período daquele pagamento?
- Rascunho e post cancelado contam na cota de publicações?
- Cota da API por usuário ou por chave? Quantas chaves por usuário?
