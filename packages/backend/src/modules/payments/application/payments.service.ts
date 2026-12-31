import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Payment, Prisma } from '../../../../generated/prisma/client';
import type { RequestMeta } from '../../auth/auth.service';
import { ReferralsService } from '../../referrals/referrals.service';
import { MailService, PaymentAlertKind } from '../../shared/mail/mail.service';
import {
  PlanAccessService,
  SIGNUP_TRIAL_PROVIDER,
} from '../../shared/plan-access/plan-access.service';
import {
  grantPublicationPack,
  restorePublicationPack,
  revokePublicationPack,
} from '../../shared/plan-access/publication-pack';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { CacheService } from '../../shared/redis/cache.service';
import {
  CreateCheckoutParams,
  PaymentEvent,
  PaymentNotification,
  PaymentProviderName,
} from '../domain/payment.ports';
import {
  CHECKOUT_TTL_MS,
  CONFIRMABLE_STATUSES,
  periodEnd,
  renewalPeriod,
  toMajor,
  withPlanHighlights,
} from '../domain/payment-rules';
import { getPublicationPackOffer, PublicationPackOfferId } from '../domain/publication-pack-offer';
import { PaymentProviderRegistry } from './payment-provider.registry';

const PROVIDER: PaymentProviderName = 'mercadopago';
const CURRENCY = 'brl';
const PENDING_REFERENCE_PREFIX = 'pending:';
const LAST_ERROR_MAX_LENGTH = 500;
const MAX_CONVERSION_ATTEMPTS = 5;
// Assinaturas inválidas por hora até avisar o dono (uma vez por hora).
const BAD_SIGNATURE_ALERT_THRESHOLD = 10;

interface ReferralConversionInput {
  userId: string;
  paymentId: string;
  planId: string;
  planPriceInCents: number;
  paidCents: number;
}

interface PaymentConfirmedNotice {
  userId: string;
  paymentId: string;
  amount: number;
  plan: { id: string; name: string; billingCycle: 'MONTHLY' | 'YEARLY' };
  previousPlanId: string | undefined;
  paymentDate: Date;
}

interface WebhookOutcome {
  /** E-mail de cobrança a disparar DEPOIS do commit (só na primeira ativação, nunca na reentrega). */
  confirmation?: PaymentConfirmedNotice;
  /** Conversão de indicação a registrar DEPOIS do commit; idempotente, e refeita na reentrega. */
  conversion?: ReferralConversionInput;
  /** E-mail de pagamento recusado/cancelado ao comprador. */
  failed?: { userId: string; status: 'rejected' | 'cancelled' };
  /** Aviso ao dono: precisa de olho humano. */
  alert?: { kind: PaymentAlertKind; paymentId?: string };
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
  maxSocialConnections: true,
  maxActiveBots: true,
  maxMonitors: true,
  enabledPlatforms: true,
} as const;

const PAYMENT_HISTORY_SELECT = {
  id: true,
  provider: true,
  amount: true,
  currency: true,
  amountInMinor: true,
  status: true,
  createdAt: true,
  expiresAt: true,
  kind: true,
  packQuantity: true,
  packOfferId: true,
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
    private readonly providerRegistry: PaymentProviderRegistry,
    private readonly cache: CacheService,
    private readonly planAccess: PlanAccessService,
    private readonly mailService: MailService,
  ) {}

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
    return this.cache.remember(ACTIVE_PLANS_CACHE_KEY, ACTIVE_PLANS_CACHE_TTL_SECONDS, async () =>
      withPlanHighlights(
        await this.prisma.plan.findMany({
          where: { isActive: true },
          select: PLAN_SELECT,
          orderBy: [{ tier: 'asc' }, { billingCycle: 'asc' }],
        }),
      ),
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
          cancelAtPeriodEnd: true,
          canceledAt: true,
          provider: true,
          plan: { select: PLAN_SELECT },
        },
      }),
      this.prisma.payment.findMany({
        where: { userId },
        select: PAYMENT_HISTORY_SELECT,
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);

    // Vigente ou vencida (ainda não rebaixada pelo job diário): a tela não deve mostrar ACTIVE de assinatura morta.
    const expired = !!subscription?.expiresAt && subscription.expiresAt.getTime() < Date.now();
    if (!subscription) {
      return { subscription: null, payments };
    }
    // Teste grátis do cadastro (BR-PAY-022): a tela mostra "teste grátis até" em vez do preço. Depois do
    // rebaixamento a assinatura é FREE e deixa de ser teste. O provedor em si não sai na resposta.
    const { provider, ...rest } = subscription;
    const trial = provider === SIGNUP_TRIAL_PROVIDER && rest.plan.tier !== 'FREE';
    return { subscription: { ...rest, expired, trial }, payments };
  }

  /** BR-PAY-019: pagamento é avulso (nada renova no provedor), então cancelar só marca; o acesso vai até `expiresAt`. */
  cancelSubscription(userId: string, meta: RequestMeta = {}) {
    return this.setCancelAtPeriodEnd(userId, true, meta);
  }

  reactivateSubscription(userId: string, meta: RequestMeta = {}) {
    return this.setCancelAtPeriodEnd(userId, false, meta);
  }

  // Só assinatura paga em vigor. O `updateMany` condicionado ao valor anterior torna a repetição (ou duas
  // chamadas juntas) sem efeito: não regrava `canceledAt` nem duplica auditoria.
  private async setCancelAtPeriodEnd(userId: string, cancel: boolean, meta: RequestMeta) {
    const now = new Date();
    const paidAndCurrent = {
      userId,
      status: 'ACTIVE',
      expiresAt: { gt: now },
      plan: { tier: { not: 'FREE' } },
      // Teste grátis não é assinatura paga (BR-PAY-022). `provider` nulo precisa do OR: `not` excluiria.
      OR: [{ provider: null }, { provider: { not: SIGNUP_TRIAL_PROVIDER } }],
    } satisfies Prisma.SubscriptionWhereInput;

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.subscription.updateMany({
        where: { ...paidAndCurrent, cancelAtPeriodEnd: !cancel },
        data: { cancelAtPeriodEnd: cancel, canceledAt: cancel ? now : null },
      });
      if (count) {
        await tx.auditLog.create({
          data: {
            action: cancel ? 'SUBSCRIPTION_CANCELED' : 'SUBSCRIPTION_REACTIVATED',
            entity: 'Subscription',
            entityId: userId,
            userId,
            ip: meta.ip,
            userAgent: meta.userAgent,
          },
        });
      }
    });

    const subscription = await this.prisma.subscription.findFirst({
      where: paidAndCurrent,
      select: { cancelAtPeriodEnd: true, canceledAt: true, expiresAt: true },
    });
    if (!subscription) {
      throw new ConflictException({
        code: 'NO_ACTIVE_PAID_SUBSCRIPTION',
        message: 'Não há assinatura paga em vigor',
      });
    }
    return subscription;
  }

  /** Histórico do próprio usuário (`where: { userId }`): `id` é o número da transação do checkout ao recibo. */
  async getMyPaymentHistory(userId: string) {
    return this.prisma.payment.findMany({
      where: { userId },
      select: PAYMENT_HISTORY_SELECT,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async createCheckout(userId: string, planId: string, ipAddress?: string) {
    const plan = await this.prisma.plan.findUnique({
      where: { id: planId },
      select: { id: true, isActive: true, name: true },
    });
    if (!plan || !plan.isActive) {
      throw new NotFoundException('Plano não encontrado');
    }

    const price = await this.prisma.planPrice.findUnique({
      where: { planId_currency: { planId: plan.id, currency: CURRENCY } },
      select: { amountMinor: true },
    });
    if (!price || price.amountMinor <= 0) {
      throw new BadRequestException(`O plano não tem preço cadastrado em "${CURRENCY}"`);
    }

    const { finalCents } = await this.referrals.referralDiscountFor(userId, {
      priceInCents: price.amountMinor,
    });

    const frontendUrl = this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';
    return this.openCheckout({
      userId,
      amountInMinor: finalCents,
      description: plan.name,
      ipAddress,
      payment: { planId: plan.id },
      successUrl: `${frontendUrl}/settings/billing?status=success`,
      failureUrl: `${frontendUrl}/settings/billing?status=failure`,
      pendingUrl: `${frontendUrl}/settings/billing?status=pending`,
    });
  }

  /**
   * Checkout do pacote de posts extras (#557, BR-PAY-022): pagamento único. O cliente escolhe só o id da oferta;
   * quantidade, validade e valor vêm de `PUBLICATION_PACK_OFFERS` (servidor) e o usuário vem do token. Oferta sem
   * preço aprovado (`priceInMinor` nulo) é recusada. Sem desconto de indicação. O crédito só acontece no webhook.
   */
  async createPublicationPackCheckout(
    userId: string,
    offerId: PublicationPackOfferId,
    ipAddress?: string,
  ) {
    await this.planAccess.assertUserActive(userId);
    // Só vende pacote a quem consegue usá-lo (plano com automação e limite mensal).
    await this.planAccess.assertCanBuyPublicationPack(userId);

    const offer = getPublicationPackOffer(offerId);
    if (!offer) {
      throw new BadRequestException('Oferta de pacote inválida');
    }
    if (offer.priceInMinor === null) {
      throw new BadRequestException(
        'Oferta indisponível: o preço desta oferta ainda não foi definido',
      );
    }
    const frontendUrl = this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';
    // `planId` fica nulo: pacote não é plano.
    return this.openCheckout({
      userId,
      amountInMinor: offer.priceInMinor,
      description: offer.description,
      ipAddress,
      payment: { kind: 'PUBLICATION_PACK', packQuantity: offer.quantity, packOfferId: offer.id },
      successUrl: `${frontendUrl}/bots?pack=success`,
      failureUrl: `${frontendUrl}/bots?pack=cancel`,
      pendingUrl: `${frontendUrl}/bots?pack=pending`,
    });
  }

  /**
   * O `Payment` nasce aqui (PENDING, com o IP de origem). `Payment.id` é o número da transação: estável do checkout
   * ao recibo, é a única referência nossa enviada ao provedor. `externalReference` é placeholder até a confirmação.
   */
  private async openCheckout(input: {
    userId: string;
    amountInMinor: number;
    description: string;
    ipAddress?: string;
    payment: Partial<Prisma.PaymentUncheckedCreateInput>;
    successUrl: string;
    failureUrl: string;
    pendingUrl: string;
  }) {
    const { userId, amountInMinor, ipAddress, payment, ...checkout } = input;
    const paymentId = randomUUID();
    const expiresAt = new Date(Date.now() + CHECKOUT_TTL_MS);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    await this.prisma.payment.create({
      data: {
        ...payment,
        id: paymentId,
        userId,
        provider: PROVIDER,
        externalReference: `${PENDING_REFERENCE_PREFIX}${paymentId}`,
        amount: toMajor(amountInMinor),
        amountInMinor,
        currency: CURRENCY,
        expiresAt,
        status: 'PENDING',
        ipAddress: ipAddress ?? null,
      },
    });

    const params: CreateCheckoutParams = {
      ...checkout,
      paymentId,
      amountInMinor,
      currency: CURRENCY,
      payerEmail: user?.email,
      expiresAt,
    };
    try {
      const { checkoutUrl } = await this.providerRegistry.resolve(PROVIDER).createCheckout(params);
      return { checkoutUrl, transactionId: paymentId, expiresAt };
    } catch (error) {
      // Checkout que o provedor recusou não fica como PENDING eterno.
      await this.prisma.payment.update({ where: { id: paymentId }, data: { status: 'FAILED' } });
      throw error;
    }
  }

  /**
   * Webhook: o provedor verifica a assinatura e consulta o estado real ANTES de qualquer acesso ao banco. Depois:
   * `WebhookEvent` RECEBIDO antes dos efeitos (chave `(provider, eventId)`), claim atômico e efeitos na mesma
   * transação; falha deixa o evento FAILED (só a mensagem truncada, nunca o payload) e devolve erro para reentrega.
   * Valor e moeda são conferidos contra o `Payment` gravado no checkout.
   */
  async handleWebhook(notification: PaymentNotification) {
    let event: PaymentEvent | null;
    try {
      event = await this.providerRegistry.resolve(PROVIDER).parseNotification(notification);
    } catch (error) {
      if (error instanceof UnauthorizedException) await this.countBadSignature();
      throw error;
    }
    return event ? this.processEvent(event) : { received: true, duplicate: false };
  }

  /**
   * Reconciliação (job expire-pending): pergunta ao provedor pelo pagamento aprovado de um `Payment` PENDING vencido
   * e o confirma pelo MESMO caminho do webhook. `false` se não há aprovado. Erro do provedor sobe (quem chama deixa o
   * Payment PENDING para a próxima rodada).
   */
  async reconcilePayment(paymentId: string): Promise<boolean> {
    const event = await this.providerRegistry.resolve(PROVIDER).findApprovedPayment(paymentId);
    // O que o provedor devolve tem de apontar para este Payment.
    if (!event || event.status !== 'CONFIRMED' || event.paymentId !== paymentId) {
      return false;
    }
    await this.processEvent(event);
    return true;
  }

  private async processEvent(event: PaymentEvent) {
    // Pix/boleto em aberto ou em análise: nada a gravar, o estado seguinte chega com outra chave.
    if (event.status === 'PENDING') {
      return { received: true, duplicate: false };
    }

    const record = await this.prisma.webhookEvent.upsert({
      where: {
        provider_externalEventId: { provider: PROVIDER, externalEventId: event.eventId },
      },
      create: {
        provider: PROVIDER,
        externalEventId: event.eventId,
        status: 'RECEIVED',
        attempts: 1,
      },
      update: { attempts: { increment: 1 } },
    });
    if (record.status === 'PROCESSED' || record.status === 'IGNORED') {
      return { received: true, duplicate: true };
    }

    let applied: WebhookOutcome | null;
    try {
      applied = await this.prisma.$transaction(async (tx) => {
        const claim = await tx.webhookEvent.updateMany({
          where: { id: record.id, status: { not: 'PROCESSED' } },
          data: { status: 'PROCESSED', processedAt: new Date(), lastError: null },
        });
        if (claim.count === 0) {
          return null;
        }
        return this.applyEvent(tx, event);
      });
    } catch (error) {
      await this.markWebhookEventFailed(record.id, error);
      // Só a chave do evento no log: o payload e dados pessoais nunca entram.
      this.logger.warn(`Webhook ${event.eventId} falhou: ${this.errorMessage(error)}`);
      throw error;
    }
    if (!applied) {
      return { received: true, duplicate: true };
    }

    // Avisos sempre depois do commit, para nunca anunciar o que a transação desfez.
    if (applied.confirmation) {
      await this.notifyPaymentConfirmed(applied.confirmation);
    }
    if (applied.failed) {
      await this.notifyPaymentFailed(applied.failed, event.providerPaymentId);
    }
    if (applied.alert) {
      await this.alert(applied.alert.kind, event.providerPaymentId, applied.alert.paymentId);
    }

    if (applied.conversion) {
      // Fora da transação de propósito: o dinheiro já está tratado, e a conversão de indicação é idempotente
      // (unique em paymentId/referredUserId).
      try {
        await this.referrals.recordConversion(applied.conversion);
      } catch (error) {
        this.logger.error(
          `Falha ao registrar conversão de indicação do pagamento ${applied.conversion.paymentId}: ${this.errorMessage(error)}`,
        );
        // O evento já está PROCESSED e o Payment CONFIRMED: sem isto a reentrega não refaria a conversão e a
        // comissão sumiria. O evento volta a FAILED e o erro sobe, então o provedor reentrega e a confirmação
        // devolve a mesma conversão. O plano já ativo não é desfeito.
        await this.markWebhookEventFailed(record.id, error);
        // Teto: passado dele o erro é tratado como permanente (para de devolver 500) e o evento fica FAILED
        // com lastError para revisão manual.
        if (record.attempts >= MAX_CONVERSION_ATTEMPTS) {
          this.logger.error(
            `Conversão do pagamento ${applied.conversion.paymentId} falhou em ${record.attempts} tentativas; evento ${record.id} fica FAILED e exige revisão manual`,
          );
          return { received: true, duplicate: false };
        }
        throw error;
      }
    }

    return { received: true, duplicate: false };
  }

  private async applyEvent(
    tx: Prisma.TransactionClient,
    event: PaymentEvent,
  ): Promise<WebhookOutcome> {
    // Serializa eventos do mesmo checkout (aprovado x estornado, dois aprovados); a trava solta no commit.
    const lockKey = `payment:${event.paymentId ?? event.providerPaymentId}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

    const local = await this.findPayment(tx, event);
    if (!local) {
      if (event.status === 'FAILED') return {};
      await this.audit(tx, 'PAYMENT_UNMATCHED_REFERENCE', event.providerPaymentId);
      return { alert: { kind: 'unmatched' } };
    }

    // Trava também por usuário: checkouts diferentes dele (dois aprovados, estorno x aprovado) leem e gravam a mesma
    // assinatura. Ordem sempre pagamento -> usuário, então não há deadlock.
    if (local.userId) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`user:${local.userId}`}))`;
    }

    // O checkout já está ligado a OUTRO pagamento do provedor: aprovado é cobrança em dobro; o resto (ex.: o estorno
    // dessa cobrança extra, ou uma tentativa recusada) não mexe no que foi vendido.
    const boundId =
      local.providerPaymentIntentId ??
      (local.externalReference.startsWith(PENDING_REFERENCE_PREFIX)
        ? null
        : local.externalReference);
    if (boundId && boundId !== event.providerPaymentId) {
      if (event.status !== 'CONFIRMED') return {};
      await this.audit(tx, 'PAYMENT_DUPLICATE_CHARGE', event.providerPaymentId, local.userId);
      return { alert: { kind: 'duplicate_charge', paymentId: local.id } };
    }

    switch (event.status) {
      case 'CONFIRMED':
        return this.applyConfirmed(tx, event, local);
      case 'FAILED': {
        const { count } = await tx.payment.updateMany({
          where: { id: local.id, status: 'PENDING' },
          data: { status: 'FAILED' },
        });
        const status = event.eventId.includes(':cancelled:') ? 'cancelled' : 'rejected';
        return count && local.userId ? { failed: { userId: local.userId, status } } : {};
      }
      case 'REVERSED':
        return this.applyReversed(tx, event, local);
      case 'RESTORED':
        return this.applyRestored(tx, event, local);
      default:
        return {};
    }
  }

  /** Pelo `Payment.id` da referência; linhas antigas, pelo id do pagamento no provedor. */
  private async findPayment(
    tx: Prisma.TransactionClient,
    event: PaymentEvent,
  ): Promise<Payment | null> {
    const byId = event.paymentId
      ? await tx.payment.findUnique({ where: { id: event.paymentId } })
      : null;
    const local =
      byId ??
      (await tx.payment.findFirst({
        where: {
          provider: PROVIDER,
          OR: [
            { providerPaymentIntentId: event.providerPaymentId },
            { externalReference: event.providerPaymentId },
          ],
        },
      }));
    return local?.provider === PROVIDER ? local : null;
  }

  private async audit(
    tx: Prisma.TransactionClient,
    action: string,
    entityId: string,
    userId?: string | null,
    entity: 'Payment' | 'Subscription' = 'Payment',
  ) {
    await tx.auditLog.create({
      data: { action, entity, entityId, userId: userId ?? undefined },
    });
  }

  private async applyConfirmed(
    tx: Prisma.TransactionClient,
    event: PaymentEvent,
    local: Payment,
  ): Promise<WebhookOutcome> {
    const userId = local.userId;
    if (!userId) {
      await this.audit(tx, 'PAYMENT_UNMATCHED_REFERENCE', event.providerPaymentId);
      return { alert: { kind: 'unmatched', paymentId: local.id } };
    }
    if (event.partiallyRefunded) {
      // Reembolso parcial não revoga; fica o rastro.
      await this.audit(tx, 'PAYMENT_PARTIAL_REFUND', event.providerPaymentId, userId);
    }
    if (local.status === 'CONFIRMED') {
      // Já confirmado: sem reativar. Mas a conversão de indicação pode ter falhado depois do commit da 1ª
      // entrega, e refazê-la é idempotente.
      return { conversion: await this.conversionOf(tx, local) };
    }
    // Estornado (ou estorno já processado antes da confirmação): aprovado atrasado nunca reativa.
    if (
      local.status === 'REFUNDED' ||
      (event.status === 'CONFIRMED' && (await this.hasProcessedReversal(tx, event)))
    ) {
      await this.audit(tx, 'PAYMENT_APPROVED_AFTER_REVERSAL', event.providerPaymentId, userId);
      return { alert: { kind: 'approved_after_reversal', paymentId: local.id } };
    }

    // Valor e moeda contra o que foi gravado no checkout.
    if (event.amountInMinor !== local.amountInMinor || event.currency !== local.currency) {
      await tx.payment.updateMany({
        where: { id: local.id, status: { in: CONFIRMABLE_STATUSES } },
        data: { status: 'FAILED' },
      });
      await this.audit(tx, 'PAYMENT_AMOUNT_MISMATCH', event.providerPaymentId, userId);
      return { alert: { kind: 'amount_mismatch', paymentId: local.id } };
    }

    if (local.kind === 'PUBLICATION_PACK') {
      return this.confirmPack(tx, event, local);
    }

    const plan = local.planId ? await tx.plan.findUnique({ where: { id: local.planId } }) : null;
    if (!plan) {
      await this.audit(tx, 'PAYMENT_UNMATCHED_REFERENCE', event.providerPaymentId, userId);
      return { alert: { kind: 'unmatched', paymentId: local.id } };
    }

    // Consultado ANTES do upsert para distinguir troca de plano de primeira assinatura/renovação.
    const previousSubscription = await tx.subscription.findUnique({
      where: { userId },
      select: { planId: true, expiresAt: true },
    });

    const startedAt = new Date();
    const { periodStart, expiresAt } = renewalPeriod(previousSubscription, plan, startedAt);
    const period = {
      currentPeriodStart: periodStart,
      currentPeriodEnd: expiresAt,
      provider: PROVIDER,
    };

    // Trava a assinatura antes do pagamento (mesma ordem dos demais fluxos: sem deadlock).
    await tx.subscription.upsert({
      where: { userId },
      update: {
        planId: plan.id,
        status: 'ACTIVE',
        startedAt,
        expiresAt,
        cancelAtPeriodEnd: false,
        canceledAt: null,
        ...period,
      },
      create: { userId, planId: plan.id, status: 'ACTIVE', startedAt, expiresAt, ...period },
    });

    // CONFIRMED vence EXPIRED/FAILED (Pix pago depois do prazo, nova tentativa de cartão).
    await tx.payment.updateMany({
      where: { id: local.id, status: { in: CONFIRMABLE_STATUSES } },
      data: {
        status: 'CONFIRMED',
        confirmedAt: startedAt,
        externalReference: event.providerPaymentId,
        providerPaymentIntentId: event.providerPaymentId,
        periodStart,
        periodEnd: expiresAt,
      },
    });

    await this.audit(tx, 'PAYMENT_CONFIRMED', userId, userId, 'Subscription');

    return {
      confirmation: {
        userId,
        paymentId: local.id,
        amount: toMajor(local.amountInMinor),
        plan,
        previousPlanId: previousSubscription?.planId,
        paymentDate: startedAt,
      },
      conversion: await this.conversionOf(tx, local),
    };
  }

  // Estorno processado antes de o aprovado ser aplicado (entregas concorrentes).
  private async hasProcessedReversal(tx: Prisma.TransactionClient, event: PaymentEvent) {
    const reversal = await tx.webhookEvent.findFirst({
      where: {
        provider: PROVIDER,
        status: 'PROCESSED',
        OR: [
          { externalEventId: { startsWith: `${event.providerPaymentId}:refunded:` } },
          { externalEventId: { startsWith: `${event.providerPaymentId}:charged_back:` } },
        ],
      },
      select: { id: true },
    });
    return !!reversal;
  }

  /** Conversão de indicação de um pagamento de plano confirmado (preço e desconto em centavos de real). */
  private async conversionOf(
    tx: Prisma.TransactionClient,
    local: Pick<Payment, 'id' | 'userId' | 'kind' | 'currency' | 'planId' | 'amountInMinor'>,
  ): Promise<ReferralConversionInput | undefined> {
    if (local.kind !== 'PLAN' || local.currency !== CURRENCY || !local.planId || !local.userId) {
      return undefined;
    }
    // Mesma fonte do checkout (PlanPrice em BRL), não `Plan.priceInCents`: senão pagar sem desconto vira "abaixo do preço".
    const price = await tx.planPrice.findUnique({
      where: { planId_currency: { planId: local.planId, currency: CURRENCY } },
      select: { amountMinor: true },
    });
    return price
      ? {
          userId: local.userId,
          paymentId: local.id,
          planId: local.planId,
          planPriceInCents: price.amountMinor,
          paidCents: local.amountInMinor,
        }
      : undefined;
  }

  /**
   * Pacote de posts extras confirmado (BR-PAY-022). Só credita saldo: nunca toca em assinatura, plano nem indicação.
   * A transição para CONFIRMED é o claim: só quem a faz credita, e o crédito ainda é idempotente por `paymentId`.
   * A quantidade é a gravada pelo servidor no checkout, nunca a do evento.
   */
  private async confirmPack(
    tx: Prisma.TransactionClient,
    event: PaymentEvent,
    local: Payment,
  ): Promise<WebhookOutcome> {
    // A validade vem da oferta gravada na linha (servidor). Oferta desconhecida ou sem quantidade: não credita e
    // deixa o rastro (sem reentrega infinita).
    const offer = getPublicationPackOffer(local.packOfferId);
    if (!local.userId || !offer || !local.packQuantity || local.packQuantity <= 0) {
      await this.audit(tx, 'PAYMENT_UNMATCHED_REFERENCE', event.providerPaymentId, local.userId);
      return { alert: { kind: 'unmatched', paymentId: local.id } };
    }
    const confirmedAt = new Date();
    const claimed = await tx.payment.updateMany({
      where: { id: local.id, status: { in: CONFIRMABLE_STATUSES } },
      data: {
        status: 'CONFIRMED',
        confirmedAt,
        externalReference: event.providerPaymentId,
        providerPaymentIntentId: event.providerPaymentId,
      },
    });
    if (claimed.count === 0) {
      return {};
    }
    await this.audit(tx, 'PUBLICATION_PACK_GRANTED', local.id, local.userId);
    await grantPublicationPack(tx, {
      userId: local.userId,
      quantity: local.packQuantity,
      paymentId: local.id,
      validity: offer.validity,
      now: confirmedAt,
    });
    return {};
  }

  /** Reembolso total ou contestação aberta: revoga o que este pagamento comprou. */
  private async applyReversed(
    tx: Prisma.TransactionClient,
    event: PaymentEvent,
    local: Payment,
  ): Promise<WebhookOutcome> {
    const kind = event.reversalKind ?? 'refunded';
    const action = kind === 'refunded' ? 'PAYMENT_REFUNDED' : 'PAYMENT_CHARGED_BACK';
    const outcome: WebhookOutcome =
      kind === 'charged_back' ? { alert: { kind: 'chargeback', paymentId: local.id } } : {};

    if (local.status === 'REFUNDED') {
      // Já revogado na abertura; a contestação perdida só deixa o rastro.
      if (event.disputeLost) {
        await this.audit(tx, 'PAYMENT_DISPUTE_LOST', local.externalReference, local.userId);
      }
      return {};
    }
    if (local.status !== 'CONFIRMED') {
      // Estornado antes de qualquer ativação: nada a revogar. O status não muda, para uma nova tentativa no mesmo
      // checkout ainda poder confirmar.
      await this.audit(tx, action, event.providerPaymentId, local.userId);
      return outcome;
    }
    if (local.kind === 'PUBLICATION_PACK') {
      await this.applyPackReversed(tx, local, kind);
    } else {
      await this.applyReversedPayment(tx, local, kind);
    }
    return outcome;
  }

  /**
   * Contestação decidida a favor do lojista: devolve o acesso revogado na abertura. Só age em Payment REFUNDED por
   * `PAYMENT_CHARGED_BACK` (um reembolso de verdade nunca é restaurado) e só se não houver pagamento
   * confirmado mais recente sustentando outro plano.
   */
  private async applyRestored(
    tx: Prisma.TransactionClient,
    event: PaymentEvent,
    local: Payment,
  ): Promise<WebhookOutcome> {
    // Nunca chegou a ativar (abertura perdida): o dinheiro é nosso, confirma.
    if (local.status !== 'REFUNDED' && local.status !== 'CONFIRMED') {
      return this.applyConfirmed(tx, event, local);
    }
    if (local.status !== 'REFUNDED' || !local.userId) {
      return {};
    }
    const chargedBack = await tx.auditLog.findFirst({
      where: {
        action: 'PAYMENT_CHARGED_BACK',
        entity: 'Payment',
        entityId: local.externalReference,
      },
      select: { id: true },
    });
    if (!chargedBack) {
      return {};
    }
    if (local.kind === 'PUBLICATION_PACK') {
      await this.restorePackAfterDispute(tx, local);
      return {};
    }

    await tx.$queryRaw`SELECT 1 FROM "Subscription" WHERE "userId" = ${local.userId} FOR UPDATE`;
    const restored = await tx.payment.updateMany({
      where: { id: local.id, status: 'REFUNDED' },
      data: { status: 'CONFIRMED' },
    });
    if (restored.count === 0) {
      return {};
    }
    await this.audit(tx, 'PAYMENT_DISPUTE_WON', local.externalReference, local.userId);

    if (await this.hasNewerConfirmedPayment(tx, local)) {
      return {};
    }
    const plan = local.planId ? await tx.plan.findUnique({ where: { id: local.planId } }) : null;
    if (!plan) {
      return {};
    }
    const startedAt = local.confirmedAt ?? local.createdAt;
    // O fim gravado na confirmação: numa renovação empilhada ele passa de `confirmedAt` + 1 ciclo. Linhas antigas
    // sem período caem no cálculo.
    const expiresAt = local.periodEnd ?? periodEnd(startedAt, plan.billingCycle);
    if (expiresAt.getTime() <= Date.now()) {
      return {}; // O período pago já acabou: o pagamento volta a CONFIRMED só no histórico.
    }
    const data = {
      planId: plan.id,
      status: 'ACTIVE' as const,
      startedAt,
      expiresAt,
      currentPeriodStart: local.periodStart ?? startedAt,
      currentPeriodEnd: expiresAt,
    };
    await tx.subscription.upsert({
      where: { userId: local.userId },
      update: { ...data, cancelAtPeriodEnd: false, canceledAt: null },
      create: { userId: local.userId, ...data },
    });
    return {};
  }

  /**
   * Estorno total ou disputa aberta de um pacote: o pagamento vira REFUNDED e o saldo RESTANTE é zerado; o que o
   * usuário já publicou não volta. Não toca em assinatura nem em plano (BR-PAY-022).
   */
  private async applyPackReversed(
    tx: Prisma.TransactionClient,
    local: { id: string; userId: string | null; status: string; externalReference: string },
    kind: 'refunded' | 'charged_back',
  ) {
    if (local.status !== 'CONFIRMED') {
      return;
    }
    const reverted = await tx.payment.updateMany({
      where: { id: local.id, status: 'CONFIRMED' },
      data: { status: 'REFUNDED' },
    });
    if (reverted.count === 0) {
      return;
    }
    await tx.auditLog.create({
      data: {
        action: kind === 'refunded' ? 'PAYMENT_REFUNDED' : 'PAYMENT_CHARGED_BACK',
        entity: 'Payment',
        entityId: local.externalReference,
        userId: local.userId ?? undefined,
      },
    });
    const { revoked } = await revokePublicationPack(tx, local.id);
    if (revoked) {
      await tx.auditLog.create({
        data: {
          action: 'PUBLICATION_PACK_REVOKED',
          entity: 'Payment',
          entityId: local.id,
          userId: local.userId ?? undefined,
        },
      });
    }
  }

  /**
   * Disputa ganha de um pacote (BR-PAY-022): o pagamento volta a CONFIRMED e o saldo que a revogação guardou é
   * devolvido, uma vez. Só o que sobrava na hora da disputa: o que o usuário já publicou não volta. Não toca em
   * assinatura nem em plano.
   */
  private async restorePackAfterDispute(
    tx: Prisma.TransactionClient,
    local: { id: string; userId: string | null; externalReference: string },
  ) {
    const restored = await tx.payment.updateMany({
      where: { id: local.id, status: 'REFUNDED' },
      data: { status: 'CONFIRMED' },
    });
    if (restored.count === 0) {
      return;
    }
    await tx.auditLog.create({
      data: {
        action: 'PAYMENT_DISPUTE_WON',
        entity: 'Payment',
        entityId: local.externalReference,
        userId: local.userId ?? undefined,
      },
    });
    const { restored: quantity } = await restorePublicationPack(tx, local.id);
    if (quantity > 0) {
      await tx.auditLog.create({
        data: {
          action: 'PUBLICATION_PACK_RESTORED',
          entity: 'Payment',
          entityId: local.id,
          userId: local.userId ?? undefined,
        },
      });
    }
  }

  /**
   * Único ponto que decide entre `billing.payment-approved` e `billing.plan-changed`
   * (planId anterior vs. novo, já consultado antes do upsert pelos dois caminhos de
   * ativação) e dispara o e-mail.
   * Fire-and-forget: `MailService` nunca lança (ver mail.service.ts).
   */
  private async notifyPaymentConfirmed(params: PaymentConfirmedNotice) {
    try {
      await this.sendPaymentConfirmedEmail(params);
    } catch (error) {
      // O dinheiro já está tratado: falha de e-mail nunca derruba nem reabre o pagamento.
      this.logger.error(`Falha ao avisar pagamento confirmado: ${this.errorMessage(error)}`);
    }
  }

  private async sendPaymentConfirmedEmail(params: PaymentConfirmedNotice) {
    const user = await this.prisma.user.findUnique({
      where: { id: params.userId },
      select: { email: true },
    });
    if (!user) {
      return;
    }

    const isPlanChange =
      params.previousPlanId !== undefined && params.previousPlanId !== params.plan.id;

    if (isPlanChange) {
      const oldPlan = await this.prisma.plan.findUnique({
        where: { id: params.previousPlanId as string },
        select: { name: true },
      });
      await this.mailService.sendPlanChangedEmail({
        to: user.email,
        userId: params.userId,
        paymentId: params.paymentId,
        oldPlanId: params.previousPlanId as string,
        oldPlanName: oldPlan?.name ?? 'anterior',
        newPlanId: params.plan.id,
        newPlanName: params.plan.name,
      });
      return;
    }

    await this.mailService.sendPaymentApprovedEmail({
      to: user.email,
      userId: params.userId,
      paymentId: params.paymentId,
      amount: params.amount,
      planName: params.plan.name,
      billingCycle: params.plan.billingCycle,
      provider: PROVIDER,
      paymentDate: params.paymentDate,
    });
  }

  /**
   * `refunded`/`charged_back`: o Payment confirmado vira REFUNDED (o enum não tem
   * CHARGED_BACK; a distinção fica na auditoria) e o plano pago é revogado, salvo
   * se já houver uma renovação paga mais recente ou a assinatura já estiver em
   * outro plano (aí o reembolso é de uma cobrança que não sustenta o plano atual).
   */
  private async applyReversedPayment(
    tx: Prisma.TransactionClient,
    local: Payment,
    kind: 'refunded' | 'charged_back',
  ): Promise<void> {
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
      return;
    }
    await tx.auditLog.create({
      data: {
        action: kind === 'refunded' ? 'PAYMENT_REFUNDED' : 'PAYMENT_CHARGED_BACK',
        entity: 'Payment',
        entityId: local.externalReference,
        userId: local.userId ?? undefined,
      },
    });

    if (!local.userId) {
      return;
    }

    if (await this.hasNewerConfirmedPayment(tx, local)) {
      return;
    }

    const subscription = await tx.subscription.findUnique({
      where: { userId: local.userId },
      select: { planId: true },
    });
    if (local.planId && subscription && subscription.planId !== local.planId) {
      return;
    }

    await this.planAccess.revokePaidPlan(local.userId, tx);
  }

  // A ordem é a da CONFIRMAÇÃO, não a do checkout: a linha PENDING nasce ao abrir o checkout. Com os
  // checkouts A e B abertos nessa ordem, B pago antes de A, o `createdAt` de A é menor que o de B e o
  // reembolso de B rebaixaria quem tem A válido. Linhas antigas sem `confirmedAt` caem no `createdAt`.
  private async hasNewerConfirmedPayment(
    tx: Prisma.TransactionClient,
    local: { id: string; userId: string | null; confirmedAt: Date | null; createdAt: Date },
  ): Promise<boolean> {
    const confirmedAt = local.confirmedAt ?? local.createdAt;
    const newerConfirmed = await tx.payment.findFirst({
      where: {
        userId: local.userId,
        status: 'CONFIRMED',
        // Pacote de posts extras não sustenta plano: nunca impede o rebaixamento de um estorno de plano.
        kind: 'PLAN',
        id: { not: local.id },
        OR: [
          { confirmedAt: { gt: confirmedAt } },
          { confirmedAt: null, createdAt: { gt: confirmedAt } },
        ],
      },
      select: { id: true },
    });
    return !!newerConfirmed;
  }

  private async notifyPaymentFailed(
    failed: { userId: string; status: 'rejected' | 'cancelled' },
    providerPaymentId: string,
  ) {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: failed.userId },
        select: { email: true },
      });
      if (!user) return;
      await this.mailService.sendPaymentFailedEmail({
        to: user.email,
        userId: failed.userId,
        providerPaymentId,
        status: failed.status,
      });
    } catch (error) {
      this.logger.error(`Falha ao avisar pagamento recusado: ${this.errorMessage(error)}`);
    }
  }

  /** E-mail ao dono (opcional). `reference` é o id do pagamento no provedor: nenhum dado pessoal. */
  private async alert(kind: PaymentAlertKind, reference: string, paymentId?: string) {
    this.logger.warn(`Alerta de pagamento: ${kind} (${reference})`);
    const to = this.configService.get<string>('PAYMENT_ALERT_EMAIL');
    if (to) {
      await this.mailService.sendPaymentAlertEmail({ to, kind, reference, paymentId });
    }
  }

  // shortcut: contador em memória, por instância e por hora; usar o Redis se houver muitas instâncias.
  private badSignatures = { hour: '', count: 0 };

  private async countBadSignature() {
    const hour = new Date().toISOString().slice(0, 13);
    if (this.badSignatures.hour !== hour) this.badSignatures = { hour, count: 0 };
    if (++this.badSignatures.count === BAD_SIGNATURE_ALERT_THRESHOLD) {
      await this.alert('invalid_signature', hour);
    }
  }
}
