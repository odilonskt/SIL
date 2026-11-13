import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../../generated/prisma/client';
import { ReferralsService } from '../referrals/referrals.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CacheService } from '../shared/redis/cache.service';
import {
  NormalizedPaymentEvent,
  PaymentProviderName,
} from './interfaces/payment-provider.interface';
import { PaymentProviderRegistry } from './payment-provider.registry';
import { MercadoPagoPayment, MercadoPagoProvider } from './providers/mercadopago.provider';

interface MercadoPagoWebhookParams {
  dataId: string;
  xSignature: string;
  xRequestId: string;
}

const MERCADOPAGO: PaymentProviderName = 'mercadopago';
const STRIPE: PaymentProviderName = 'stripe';
// Compatibilidade com o nome usado antes da extração (ver seção 2 de tasks.md).
const PROVIDER = MERCADOPAGO;

// Só estes status do Mercado Pago têm efeito a registrar. `pending`, `in_process`,
// `authorized`, `rejected`, `cancelled`... respondem 200 sem gravar evento, para o
// `approved` seguinte do mesmo pagamento nunca ser descartado como duplicado.
const TERMINAL_STATUSES = ['approved', 'refunded', 'charged_back'] as const;
type TerminalStatus = (typeof TERMINAL_STATUSES)[number];
const isTerminalStatus = (status: string): status is TerminalStatus =>
  (TERMINAL_STATUSES as readonly string[]).includes(status);

// A preferência é criada com `currency_id: 'BRL'` (ver MercadoPagoProvider.createCheckout).
const EXPECTED_CURRENCY = 'BRL';
const PENDING_REFERENCE_PREFIX = 'pending:';
const LAST_ERROR_MAX_LENGTH = 500;
const MAX_CONVERSION_ATTEMPTS = 5;

interface ReferralConversionInput {
  userId: string;
  paymentId: string;
  planId: string;
  planPriceInCents: number;
  paidCents: number;
}

interface TerminalOutcome {
  conversion?: ReferralConversionInput;
}

const PLAN_SELECT = {
  id: true,
  tier: true,
  billingCycle: true,
  name: true,
  priceInCents: true,
  maxAffiliateLinksPerMonth: true,
  apiEnabled: true,
  automaticModeEnabled: true,
  maxAiGenerationsPerMonth: true,
  maxApiRequestsPerMonth: true,
  maxPublicationsPerMonth: true,
  maxTeamMembers: true,
} as const;

const ACTIVE_PLANS_CACHE_KEY = 'cache:plans:active';
const ACTIVE_PLANS_CACHE_TTL_SECONDS = 300;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly referrals: ReferralsService,
    private readonly mercadoPagoProvider: MercadoPagoProvider,
    private readonly providerRegistry: PaymentProviderRegistry,
    private readonly cache: CacheService,
    private readonly planAccess: PlanAccessService,
  ) {}

  async handleMercadoPagoWebhook(params: MercadoPagoWebhookParams) {
    // Lança 503/401 conforme o caso (comportamento preservado byte a byte: ver
    // `MercadoPagoProvider.verifySignature`, extraído sem mudar nada aqui).
    this.mercadoPagoProvider.verifySignature({
      xSignature: params.xSignature,
      xRequestId: params.xRequestId,
      dataId: params.dataId,
    });

    // Nunca confiamos no corpo do webhook para saber o status: ele só diz QUAL
    // pagamento consultar. A verdade vem da API do Mercado Pago. A consulta é
    // sempre feita (mesmo para reentrega): a idempotência é por id + status
    // REAL, que só se conhece depois dela.
    const payment = await this.mercadoPagoProvider.fetchRealPayment(params.dataId);

    return this.processMercadoPagoPayment(payment);
  }

  /**
   * Admin reprocessa um evento FAILED: reconsulta o estado real do pagamento e
   * roda o mesmo pipeline do webhook. Os efeitos são idempotentes (Payment já
   * CONFIRMED vira no-op; o claim do evento é atômico), então reprocessar nunca
   * duplica ativação, revogação nem auditoria de pagamento.
   */
  async reprocessWebhookEvent(eventId: string, adminUserId: string) {
    const event = await this.prisma.webhookEvent.findUnique({ where: { id: eventId } });
    if (!event) {
      throw new NotFoundException('Evento de webhook não encontrado');
    }
    if (event.provider !== PROVIDER) {
      throw new BadRequestException('Só eventos do Mercado Pago podem ser reprocessados aqui');
    }
    if (event.status !== 'FAILED') {
      throw new BadRequestException('Só eventos com status FAILED podem ser reprocessados');
    }

    await this.prisma.auditLog.create({
      data: {
        action: 'WEBHOOK_EVENT_REPROCESSED',
        entity: 'WebhookEvent',
        entityId: event.id,
        userId: adminUserId,
      },
    });

    const providerPaymentId = event.externalEventId.split(':')[0];
    const payment = await this.mercadoPagoProvider.fetchRealPayment(providerPaymentId);
    await this.processMercadoPagoPayment(payment);

    // Se o estado real mudou desde a falha, o evento antigo não tem mais o que
    // reprocessar: o novo estado já foi tratado sob a chave nova.
    const stillSameKey = `${payment.id}:${payment.status}` === event.externalEventId;
    if (!stillSameKey) {
      await this.prisma.webhookEvent.update({
        where: { id: event.id },
        data: { status: 'IGNORED', lastError: `Estado real mudou para ${payment.status}` },
      });
    }

    const after = await this.prisma.webhookEvent.findUnique({ where: { id: event.id } });
    return { reprocessed: true, status: after?.status ?? 'FAILED' };
  }

  private async processMercadoPagoPayment(payment: MercadoPagoPayment) {
    if (!isTerminalStatus(payment.status)) {
      return { received: true, duplicate: false };
    }

    // Registro ANTES dos efeitos (upsert atômico): uma falha no meio deixa rastro
    // (RECEIVED/FAILED) em vez de sumir. A chave é "<id>:<status real>".
    const externalEventId = `${payment.id}:${payment.status}`;
    const event = await this.prisma.webhookEvent.upsert({
      where: { provider_externalEventId: { provider: PROVIDER, externalEventId } },
      create: { provider: PROVIDER, externalEventId, status: 'RECEIVED', attempts: 1 },
      update: { attempts: { increment: 1 } },
    });
    if (event.status === 'PROCESSED' || event.status === 'IGNORED') {
      return { received: true, duplicate: true };
    }

    let outcome: TerminalOutcome | null;
    try {
      outcome = await this.prisma.$transaction(async (tx) => {
        // Claim atômico: entregas simultâneas bloqueiam na mesma linha e só uma
        // vence. Se os efeitos abaixo lançarem, a transação inteira desfaz,
        // inclusive este claim, e o evento fica elegível para nova tentativa.
        const claim = await tx.webhookEvent.updateMany({
          where: { id: event.id, status: { not: 'PROCESSED' } },
          data: { status: 'PROCESSED', processedAt: new Date(), lastError: null },
        });
        if (claim.count === 0) {
          return null;
        }
        // Serializa approved x refunded/charged_back do MESMO pagamento (eventos com chaves
        // diferentes, transações concorrentes): sem isto, um `refunded` que roda antes de
        // o `approved` commitar vê o Payment ainda inexistente, fica PROCESSED sem efeito e
        // o plano acaba ativo num pagamento reembolsado. O lock cai no commit/rollback.
        await this.lockProviderPayment(tx, String(payment.id));
        return payment.status === 'approved'
          ? this.applyApprovedPayment(tx, payment)
          : this.applyReversedPayment(tx, payment, payment.status as 'refunded' | 'charged_back');
      });
    } catch (error) {
      await this.markWebhookEventFailed(event.id, error);
      throw error;
    }

    if (!outcome) {
      return { received: true, duplicate: true };
    }

    if (outcome.conversion) {
      // Depois do commit e fora dele de propósito: o dinheiro já está tratado, e a
      // conversão de indicação é idempotente (unique em paymentId/referredUserId).
      try {
        await this.referrals.recordConversion(outcome.conversion);
      } catch (error) {
        this.logger.error(
          `Falha ao registrar conversão de indicação do pagamento ${payment.id}: ${this.errorMessage(error)}`,
        );
        // O evento já está PROCESSED e o Payment CONFIRMED: sem isto a reentrega não refaria a conversão e a
        // comissão sumiria. O evento volta a FAILED e o erro sobe, então o provedor reentrega (ou o admin
        // reprocessa) e `conversionOf` devolve a mesma conversão. O plano já ativo não é desfeito.
        await this.markWebhookEventFailed(event.id, error);
        // Teto: passado dele, o erro é tratado como permanente. Para de devolver 500 (o provedor deixa de
        // reentregar) e o evento fica FAILED com lastError para o admin reprocessar após corrigir a causa.
        if (event.attempts >= MAX_CONVERSION_ATTEMPTS) {
          this.logger.error(
            `Conversão do pagamento ${payment.id} falhou em ${event.attempts} tentativas; evento ${event.id} ` +
              'fica FAILED e exige reprocesso manual',
          );
          return { received: true, duplicate: false };
        }
        throw error;
      }
    }

    return { received: true, duplicate: false };
  }

  // `hashtext` reduz a chave a 32 bits: uma colisão só serializa dois pagamentos sem relação
  // (nunca deixa de proteger o mesmo pagamento). `$executeRaw` (e não `$queryRaw`) porque
  // `pg_advisory_xact_lock` devolve `void`, que o desserializador de linhas não aceita.
  private async lockProviderPayment(tx: Prisma.TransactionClient, providerPaymentId: string) {
    const key = `${PROVIDER}:${providerPaymentId}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
  }

  private async markWebhookEventFailed(eventId: string, error: unknown) {
    try {
      await this.prisma.webhookEvent.update({
        where: { id: eventId },
        data: { status: 'FAILED', lastError: this.errorMessage(error) },
      });
    } catch (markError) {
      // Nunca mascara o erro original do processamento.
      this.logger.error(
        `Não foi possível marcar o evento ${eventId} como FAILED: ${this.errorMessage(markError)}`,
      );
    }
  }

  // Só a mensagem, truncada: sem stack trace nem payload do provedor.
  private errorMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    return message.slice(0, LAST_ERROR_MAX_LENGTH);
  }

  // Catalogo publico e igual para todos; so muda por seed/DB, entao TTL curto dispensa invalidacao.
  async listPlans() {
    return this.cache.remember(ACTIVE_PLANS_CACHE_KEY, ACTIVE_PLANS_CACHE_TTL_SECONDS, () =>
      this.prisma.plan.findMany({
        where: { isActive: true },
        select: PLAN_SELECT,
        orderBy: [{ tier: 'asc' }, { billingCycle: 'asc' }],
      }),
    );
  }

  async getMySubscription(userId: string) {
    const [subscription, payments] = await Promise.all([
      this.prisma.subscription.findUnique({
        where: { userId },
        select: {
          status: true,
          startedAt: true,
          expiresAt: true,
          plan: { select: PLAN_SELECT },
        },
      }),
      this.prisma.payment.findMany({
        where: { userId },
        select: {
          id: true,
          provider: true,
          amount: true,
          status: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);

    return { subscription, payments };
  }

  async createCheckout(
    userId: string,
    planId: string,
    providerName: PaymentProviderName = MERCADOPAGO,
    currency?: string,
    ipAddress?: string,
  ) {
    // Moeda não decidida para o Mercado Pago (issue #100 em aberto): nunca inferimos
    // um padrão, só exigimos o parâmetro explicitamente para provedores que
    // efetivamente cobram na moeda informada (ver stripe-checkout spec).
    if (providerName === STRIPE && !currency) {
      throw new BadRequestException('currency é obrigatório para checkout com provider "stripe"');
    }

    const plan = await this.prisma.plan.findUnique({
      where: { id: planId },
      select: { id: true, isActive: true, name: true, priceInCents: true },
    });
    if (!plan || !plan.isActive) {
      throw new NotFoundException('Plano não encontrado');
    }

    const frontendUrl = this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';

    const { finalCents } = await this.referrals.referralDiscountFor(userId, plan);

    // O Payment nasce aqui (PENDING, com o IP de origem do checkout). `Payment.id` é o
    // número da transação: estável do checkout ao recibo, vai no external_reference
    // do provedor para o webhook achar esta linha, e é o que o usuário vê.
    // `externalReference` é placeholder único até o provedor devolver o id real.
    const paymentId = randomUUID();
    await this.prisma.payment.create({
      data: {
        id: paymentId,
        userId,
        provider: providerName,
        externalReference: `${PENDING_REFERENCE_PREFIX}${paymentId}`,
        amount: finalCents / 100,
        status: 'PENDING',
        ipAddress: ipAddress ?? null,
        // O webhook só ativa se este plano bater com o do external_reference.
        planId: plan.id,
      },
    });

    const provider = this.providerRegistry.resolve(providerName);
    try {
      const result = await provider.createCheckout({
        amount: finalCents,
        // Para o Mercado Pago, este campo é ignorado de propósito (sempre cobra em
        // BRL) — mantido explícito por ser parte do contrato comum `PaymentProvider`.
        currency: currency ?? 'brl',
        description: plan.name,
        // 3º segmento = Payment.id local (parseExternalReference aceita 2 ou 3).
        externalReference: `${userId}:${plan.id}:${paymentId}`,
        successUrl: `${frontendUrl}/settings/billing?status=success`,
        failureUrl: `${frontendUrl}/settings/billing?status=failure`,
        pendingUrl: `${frontendUrl}/settings/billing?status=pending`,
      });

      return { ...result, transactionId: paymentId };
    } catch (error) {
      // Checkout que o provedor recusou não fica como PENDING eterno.
      await this.prisma.payment.update({ where: { id: paymentId }, data: { status: 'FAILED' } });
      throw error;
    }
  }

  /**
   * Webhook da Stripe: `parseWebhookEvent` já verifica a assinatura e normaliza o
   * evento antes de qualquer leitura de banco (`StripeProvider.parseWebhookEvent`).
   * Idempotência por `WebhookEvent` (provider + externalEventId = `event.id` da
   * Stripe, já único por mudança de estado — ver design.md). Evento `IGNORED`
   * responde sucesso sem gravar nada, igual ao tratamento Stripe descrito no spec.
   */
  async handleStripeWebhook(rawBody: Buffer, signature: string | undefined) {
    const provider = this.providerRegistry.resolve(STRIPE);
    const event = await provider.parseWebhookEvent({
      rawBody,
      headers: { 'stripe-signature': signature ?? '' },
      query: {},
    });

    if (event.status === 'IGNORED') {
      return { received: true, duplicate: false };
    }

    const alreadyProcessed = await this.prisma.webhookEvent.findUnique({
      where: {
        provider_externalEventId: {
          provider: STRIPE,
          externalEventId: event.externalEventId,
        },
      },
    });
    if (alreadyProcessed) {
      return { received: true, duplicate: true };
    }

    await this.activateSubscriptionFromNormalizedEvent(event);

    // Fluxo Stripe ainda grava depois do efeito: a linha já nasce PROCESSED.
    await this.prisma.webhookEvent.create({
      data: {
        provider: STRIPE,
        externalEventId: event.externalEventId,
        status: 'PROCESSED',
        processedAt: new Date(),
      },
    });

    return { received: true, duplicate: false };
  }

  /**
   * Caminho de ativação para providers que já entregam o evento normalizado
   * (hoje só a Stripe). Não reaproveita `applyApprovedPayment` (lógica
   * específica do Mercado Pago, incluindo desconto de indicação) para não alterar
   * seu comportamento nem recriar a correção que `fix-payment-webhook-idempotency`
   * está fazendo nela — ver nota de sobreposição em proposal.md.
   */
  private async activateSubscriptionFromNormalizedEvent(event: NormalizedPaymentEvent) {
    const reference = this.parseExternalReference(event.externalReference);
    const plan = reference
      ? await this.prisma.plan.findUnique({ where: { id: reference.planId } })
      : null;

    if (!reference || !plan) {
      // Referência não reconhecível ou plano inexistente: nunca descarta em
      // silêncio (auditável), mas responde sucesso para não gerar reentrega
      // infinita da Stripe (ver cenário "Sessão sem referência reconhecível").
      await this.prisma.auditLog.create({
        data: {
          action: 'PAYMENT_UNMATCHED_REFERENCE',
          entity: 'Payment',
          entityId: event.paymentExternalReference,
          userId: reference?.userId,
        },
      });
      return;
    }

    const startedAt = new Date();
    const expiresAt = new Date(startedAt);
    expiresAt.setDate(expiresAt.getDate() + (plan.billingCycle === 'YEARLY' ? 365 : 30));

    await this.prisma.subscription.upsert({
      where: { userId: reference.userId },
      update: { planId: plan.id, status: 'ACTIVE', startedAt, expiresAt },
      create: {
        userId: reference.userId,
        planId: plan.id,
        status: 'ACTIVE',
        startedAt,
        expiresAt,
      },
    });

    await this.settleConfirmedPayment(this.prisma, {
      userId: reference.userId,
      provider: STRIPE,
      externalReference: event.paymentExternalReference,
      amount: event.amount,
      checkoutPaymentId: reference.checkoutPaymentId,
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'PAYMENT_CONFIRMED',
        entity: 'Subscription',
        entityId: reference.userId,
        userId: reference.userId,
      },
    });
  }

  private async applyApprovedPayment(
    tx: Prisma.TransactionClient,
    payment: MercadoPagoPayment,
  ): Promise<TerminalOutcome> {
    const externalReference = String(payment.id);

    // Ativação idempotente pelo registro do pagamento: reentrega de um approved
    // já confirmado (inclusive linha anterior à chave "<id>:<status>") não
    // recalcula startedAt/expiresAt.
    const existing = await tx.payment.findUnique({ where: { externalReference } });
    if (existing?.status === 'CONFIRMED') {
      // Sem reativar. Mas a conversão de indicação pode ter falhado depois do commit da primeira entrega:
      // devolvê-la aqui deixa a reentrega refazê-la (`recordConversion` é idempotente).
      return this.conversionOf(tx, payment, existing.id);
    }

    // Estado terminal de reversão (o enum só tem REFUNDED; charged_back também cai nele):
    // um `approved` que chega depois NUNCA reativa o plano nem sobrescreve o estado.
    if (existing?.status === 'REFUNDED' || (await this.hasProcessedReversal(tx, payment.id))) {
      await this.auditApprovedAfterReversal(tx, externalReference, existing?.userId);
      return {};
    }

    const reference = this.parseExternalReference(payment.external_reference);
    const plan = reference ? await tx.plan.findUnique({ where: { id: reference.planId } }) : null;

    // O Payment PENDING criado no checkout é obrigatório: precisa existir, ser deste usuário
    // e deste plano (3º e 2º segmentos do external_reference). Sem ele (referência antiga de
    // 2 segmentos, id de outro usuário, plano trocado, pagamento extra sobre a mesma
    // preferência ou linha local inesperada com este id do provedor) não ativa nada.
    const pending =
      reference?.checkoutPaymentId && !existing
        ? await tx.payment.findFirst({
            where: {
              id: reference.checkoutPaymentId,
              userId: reference.userId,
              provider: PROVIDER,
              status: 'PENDING',
              planId: reference.planId,
            },
            select: { id: true },
          })
        : null;
    if (!reference || !plan || !pending) {
      // Nunca descarta em silêncio: auditável, e responde 200 para o provedor não
      // reentregar para sempre. Sem userId no log (a referência não é confiável).
      await tx.auditLog.create({
        data: {
          action: 'PAYMENT_UNMATCHED_REFERENCE',
          entity: 'Payment',
          entityId: externalReference,
        },
      });
      return {};
    }

    // Valor e moeda contra o plano. Aceita o preço do plano ou, para indicado, o
    // preço com desconto de indicação que o checkout pode ter cobrado. Divergência
    // (inclusive preço alterado entre checkout e pagamento) não ativa nada e fica
    // para tratamento manual. A leitura usa `tx`: pelo `this.prisma` tomaria uma 2ª
    // conexão do pool enquanto a transação segura a 1ª.
    const paidCents = Math.round(payment.transaction_amount * 100);
    const acceptedCents = await this.referrals.acceptedPaidCents(reference.userId, plan, tx);
    const amountMatches = acceptedCents.includes(paidCents);
    if (!amountMatches || payment.currency_id !== EXPECTED_CURRENCY) {
      await tx.auditLog.create({
        data: { action: 'PAYMENT_AMOUNT_MISMATCH', entity: 'Payment', entityId: externalReference },
      });
      return {};
    }

    const startedAt = new Date();
    const expiresAt = new Date(startedAt);
    expiresAt.setDate(expiresAt.getDate() + (plan.billingCycle === 'YEARLY' ? 365 : 30));

    await tx.subscription.upsert({
      where: { userId: reference.userId },
      update: { planId: plan.id, status: 'ACTIVE', startedAt, expiresAt },
      create: {
        userId: reference.userId,
        planId: plan.id,
        status: 'ACTIVE',
        startedAt,
        expiresAt,
      },
    });

    const savedPayment = await this.promotePendingPayment(tx, {
      pendingId: pending.id,
      externalReference,
      amount: payment.transaction_amount,
    });

    await tx.auditLog.create({
      data: {
        action: 'PAYMENT_CONFIRMED',
        entity: 'Subscription',
        entityId: reference.userId,
        userId: reference.userId,
      },
    });

    return {
      conversion: {
        userId: reference.userId,
        paymentId: savedPayment.id,
        planId: plan.id,
        planPriceInCents: plan.priceInCents,
        paidCents,
      },
    };
  }

  // Só a conversão de indicação de um approved já aplicado; sem referência ou plano não há o que refazer
  // (e nada é auditado: o approved original já passou pelas checagens).
  private async conversionOf(
    tx: Prisma.TransactionClient,
    payment: MercadoPagoPayment,
    paymentId: string,
  ): Promise<TerminalOutcome> {
    const reference = this.parseExternalReference(payment.external_reference);
    const plan = reference ? await tx.plan.findUnique({ where: { id: reference.planId } }) : null;
    if (!reference || !plan) {
      return {};
    }
    return {
      conversion: {
        userId: reference.userId,
        paymentId,
        planId: plan.id,
        planPriceInCents: plan.priceInCents,
        paidCents: Math.round(payment.transaction_amount * 100),
      },
    };
  }

  /**
   * `refunded`/`charged_back`: o Payment confirmado vira REFUNDED (o enum não tem
   * CHARGED_BACK; a distinção fica na auditoria) e o plano pago é revogado, salvo
   * se já houver uma renovação paga mais recente ou a assinatura já estiver em
   * outro plano (aí o reembolso é de uma cobrança que não sustenta o plano atual).
   */
  private async applyReversedPayment(
    tx: Prisma.TransactionClient,
    payment: MercadoPagoPayment,
    status: 'refunded' | 'charged_back',
  ): Promise<TerminalOutcome> {
    const externalReference = String(payment.id);
    const local = await tx.payment.findUnique({ where: { externalReference } });
    if (!local || local.status !== 'CONFIRMED') {
      return {};
    }

    // Trava a assinatura ANTES de decidir pela revogação (mesma ordem do approved: assinatura, depois
    // pagamento, então sem deadlock). Uma renovação concorrente ou espera este commit, ou já commitou e a
    // checagem de renovação abaixo a enxerga; sem a trava ela podia ser revogada logo após pagar.
    if (local.userId) {
      await tx.$queryRaw`SELECT 1 FROM "Subscription" WHERE "userId" = ${local.userId} FOR UPDATE`;
    }

    // `local` foi lido antes da trava: `refunded` e `charged_back` têm chaves de evento diferentes e podem
    // chegar juntos. Só quem ainda vê CONFIRMED aqui reverte; o outro sai sem auditoria nem revogação duplicadas.
    const reverted = await tx.payment.updateMany({
      where: { id: local.id, status: 'CONFIRMED' },
      data: { status: 'REFUNDED' },
    });
    if (reverted.count === 0) {
      return {};
    }
    await tx.auditLog.create({
      data: {
        action: status === 'refunded' ? 'PAYMENT_REFUNDED' : 'PAYMENT_CHARGED_BACK',
        entity: 'Payment',
        entityId: externalReference,
        userId: local.userId ?? undefined,
      },
    });

    if (!local.userId) {
      return {};
    }

    // A ordem é a da CONFIRMAÇÃO, não a do checkout: a linha PENDING nasce ao abrir o checkout. Com os
    // checkouts A e B abertos nessa ordem, B pago antes de A, o `createdAt` de A é menor que o de B e o
    // reembolso de B rebaixaria quem tem A válido. Linhas antigas sem `confirmedAt` caem no `createdAt`.
    const confirmedAt = local.confirmedAt ?? local.createdAt;
    const newerConfirmed = await tx.payment.findFirst({
      where: {
        userId: local.userId,
        status: 'CONFIRMED',
        id: { not: local.id },
        OR: [
          { confirmedAt: { gt: confirmedAt } },
          { confirmedAt: null, createdAt: { gt: confirmedAt } },
        ],
      },
      select: { id: true },
    });
    if (newerConfirmed) {
      return {};
    }

    const reference = this.parseExternalReference(payment.external_reference);
    const subscription = await tx.subscription.findUnique({
      where: { userId: local.userId },
      select: { planId: true },
    });
    if (reference && subscription && subscription.planId !== reference.planId) {
      return {};
    }

    await this.planAccess.revokePaidPlan(local.userId, tx);
    return {};
  }

  // Reversão já processada (refunded/charged_back) para este pagamento do provedor, mesmo
  // que sem efeito local (o `refunded` rodou antes de o Payment existir).
  private async hasProcessedReversal(tx: Prisma.TransactionClient, providerPaymentId: number) {
    const reversal = await tx.webhookEvent.findFirst({
      where: {
        provider: PROVIDER,
        externalEventId: { in: [`${providerPaymentId}:refunded`, `${providerPaymentId}:charged_back`] },
        status: 'PROCESSED',
      },
      select: { id: true },
    });
    return Boolean(reversal);
  }

  private async auditApprovedAfterReversal(
    tx: Prisma.TransactionClient,
    externalReference: string,
    userId?: string | null,
  ) {
    await tx.auditLog.create({
      data: {
        action: 'PAYMENT_APPROVED_AFTER_REVERSAL',
        entity: 'Payment',
        entityId: externalReference,
        userId: userId ?? undefined,
      },
    });
  }

  // PENDING do checkout -> CONFIRMED, com o id do pagamento no provedor (mesmo
  // `Payment.id`, IP e planId preservados).
  private promotePendingPayment(
    db: Pick<PrismaService, 'payment'>,
    input: { pendingId: string; externalReference: string; amount: number },
  ) {
    return db.payment.update({
      where: { id: input.pendingId },
      data: {
        externalReference: input.externalReference,
        amount: input.amount,
        status: 'CONFIRMED',
        confirmedAt: new Date(),
      },
    });
  }

  /**
   * Caminho da Stripe (o Mercado Pago NÃO passa por aqui: exige o PENDING do checkout em
   * `applyApprovedPayment`). Se o checkout deixou uma linha PENDING deste usuário (3º
   * segmento do external_reference), ela é promovida; senão, upsert pelo id do provedor.
   * O upsert nunca sobrescreve um Payment já existente (CONFIRMED/REFUNDED): estado
   * terminal não é reaberto. Conferência de valor/moeda da Stripe: issue de follow-up.
   */
  private async settleConfirmedPayment(
    db: Pick<PrismaService, 'payment'>,
    input: {
      userId: string;
      provider: string;
      externalReference: string;
      amount: number;
      checkoutPaymentId?: string;
    },
  ) {
    if (input.checkoutPaymentId) {
      const pending = await db.payment.findFirst({
        where: { id: input.checkoutPaymentId, userId: input.userId, status: 'PENDING' },
        select: { id: true },
      });
      if (pending) {
        return this.promotePendingPayment(db, {
          pendingId: pending.id,
          externalReference: input.externalReference,
          amount: input.amount,
        });
      }
    }

    return db.payment.upsert({
      where: { externalReference: input.externalReference },
      update: {},
      create: {
        userId: input.userId,
        provider: input.provider,
        externalReference: input.externalReference,
        amount: input.amount,
        status: 'CONFIRMED',
        confirmedAt: new Date(),
      },
    });
  }

  // Convenção própria: external_reference = "<userId>:<planId>:<paymentId>". O parse aceita
  // 2 segmentos (referências antigas; Stripe), mas a ativação do Mercado Pago exige o 3º
  // (Payment.id do PENDING do checkout) em `applyApprovedPayment`.
  private parseExternalReference(
    reference?: string | null,
  ): { userId: string; planId: string; checkoutPaymentId?: string } | null {
    if (!reference) {
      return null;
    }
    const [userId, planId, checkoutPaymentId] = reference.split(':');
    if (!userId || !planId) {
      return null;
    }
    return { userId, planId, checkoutPaymentId: checkoutPaymentId || undefined };
  }
}
