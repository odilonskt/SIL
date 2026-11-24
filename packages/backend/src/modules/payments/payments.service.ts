import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../../generated/prisma/client';
import { ReferralsService } from '../referrals/referrals.service';
import { MailService } from '../shared/mail/mail.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import {
  grantPublicationPack,
  restorePublicationPack,
  revokePublicationPack,
} from '../shared/plan-access/publication-pack';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CacheService } from '../shared/redis/cache.service';
import {
  NormalizedPaymentEvent,
  PaymentProviderName,
} from './interfaces/payment-provider.interface';
import { PaymentProviderRegistry } from './payment-provider.registry';
import { MercadoPagoPayment, MercadoPagoProvider } from './providers/mercadopago.provider';
import { minorToMajor } from './utils/currency';
import { getPublicationPackOffer, PublicationPackOfferId } from './utils/publication-pack-offer';
import { stripePriceLookupKey } from './utils/stripe-catalog';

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
const MERCADOPAGO_CURRENCY = 'brl';
const DEFAULT_STRIPE_CURRENCIES = ['brl', 'usd', 'eur'];
const DEFAULT_CHECKOUT_TTL_MINUTES = 30;
const MINUTE_MS = 60_000;
// A Stripe exige expires_at entre 30 min e 24 h a contar do recebimento: sem folga, um TTL de 30 min chega com
// 29 min e 58 s e a criação é recusada.
const CHECKOUT_EXPIRY_MARGIN_MS = MINUTE_MS;
const STRIPE_MAX_CHECKOUT_MS = 24 * 60 * MINUTE_MS - CHECKOUT_EXPIRY_MARGIN_MS;
// Pagamento que o checkout ainda pode transformar em CONFIRMED: PENDING, EXPIRED (confirmação tardia vence a
// expiração) e FAILED (nova tentativa de cartão na mesma sessão depois de uma recusa).
const CONFIRMABLE_STATUSES: Array<'PENDING' | 'EXPIRED' | 'FAILED'> = [
  'PENDING',
  'EXPIRED',
  'FAILED',
];
// Só estes IGNORED da Stripe deixam rastro (AuditLog + WebhookEvent); os demais respondem 200 sem gravar nada.
const AUDITED_IGNORED_PREFIXES = ['partial_refund', 'dispute_closed_'];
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

interface PaymentConfirmedNotice {
  userId: string;
  paymentId: string;
  amount: number;
  /** Moeda ISO do valor (a Stripe cobra em várias; o Mercado Pago só em BRL). */
  currency: string;
  plan: { id: string; name: string; billingCycle: 'MONTHLY' | 'YEARLY' };
  previousPlanId: string | undefined;
  paymentDate: Date;
  provider: PaymentProviderName;
}

interface TerminalOutcome {
  /** E-mail de cobrança a disparar DEPOIS do commit (só na primeira ativação, nunca na reentrega). */
  confirmation?: PaymentConfirmedNotice;
  conversion?: ReferralConversionInput;
}

/**
 * Entrada neutra de `applyReversedPayment` (independente de provedor): o Mercado Pago a monta com o id do
 * pagamento e o plano da referência; a Stripe, com o `externalReference` já resolvido do `Payment` local.
 */
interface ReversalInput {
  /** `Payment.externalReference` do pagamento confirmado. */
  externalReference: string;
  /** Plano vendido; ausente cai em `Payment.planId`. Se a assinatura estiver em outro plano, não revoga. */
  planId?: string | null;
  kind: 'refunded' | 'charged_back';
}

/**
 * Período que um pagamento aprovado compra (#93, #101). Renovar o MESMO plano com assinatura ainda vigente soma o
 * ciclo ao vencimento atual (o período novo começa onde o anterior termina), então pagar antes do fim não perde
 * dias. Troca de plano e assinatura vencida contam a partir de agora (pró-rata de troca é a #102).
 */
export function renewalPeriod(
  previous: { planId: string; expiresAt: Date | null } | null,
  plan: { id: string; billingCycle: string },
  now: Date,
): { periodStart: Date; expiresAt: Date } {
  const stillValid =
    previous?.planId === plan.id && !!previous.expiresAt && previous.expiresAt > now;
  const periodStart = new Date(stillValid ? previous.expiresAt! : now);
  const expiresAt = new Date(periodStart);
  expiresAt.setDate(expiresAt.getDate() + (plan.billingCycle === 'YEARLY' ? 365 : 30));
  return { periodStart, expiresAt };
}

/** Fim do novo período (#93). */
export function renewalExpiry(
  previous: { planId: string; expiresAt: Date | null } | null,
  plan: { id: string; billingCycle: string },
  now: Date,
): Date {
  return renewalPeriod(previous, plan, now).expiresAt;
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
    private readonly mercadoPagoProvider: MercadoPagoProvider,
    private readonly providerRegistry: PaymentProviderRegistry,
    private readonly cache: CacheService,
    private readonly planAccess: PlanAccessService,
    private readonly mailService: MailService,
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
      if (payment.status === 'rejected' || payment.status === 'cancelled') {
        // Não grava Payment nem WebhookEvent (a develop responde 200 sem evento para esses status);
        // o aviso ao cliente é deduplicado pela dedupeKey do e-mail (id do MP + status).
        await this.sendPaymentFailedNotification(payment);
      }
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
          : this.applyReversedPayment(tx, {
              externalReference: String(payment.id),
              planId: this.parseExternalReference(payment.external_reference)?.planId,
              kind: payment.status as 'refunded' | 'charged_back',
            });
      });
    } catch (error) {
      await this.markWebhookEventFailed(event.id, error);
      throw error;
    }

    if (!outcome) {
      return { received: true, duplicate: true };
    }

    if (outcome.confirmation) {
      // Depois do commit, para nunca avisar de um pagamento que a transação desfez.
      await this.notifyPaymentConfirmed(outcome.confirmation);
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
        select: PAYMENT_HISTORY_SELECT,
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);

    // Vigente ou vencida (ainda não rebaixada pelo job diário): a tela não deve mostrar ACTIVE de assinatura morta.
    const expired = !!subscription?.expiresAt && subscription.expiresAt.getTime() < Date.now();
    return { subscription: subscription && { ...subscription, expired }, payments };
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

  async createCheckout(
    userId: string,
    planId: string,
    providerName: PaymentProviderName = MERCADOPAGO,
    currency?: string,
    ipAddress?: string,
  ) {
    // Stripe cobra na moeda pedida; Mercado Pago só em BRL (a moeda do DTO é ignorada de propósito).
    const isStripe = providerName === STRIPE;
    if (isStripe && !currency) {
      throw new BadRequestException('currency é obrigatório para checkout com provider "stripe"');
    }
    const chargeCurrency = isStripe ? (currency as string).toLowerCase() : MERCADOPAGO_CURRENCY;
    if (isStripe) {
      const enabled =
        this.configService.get<string[]>('STRIPE_ENABLED_CURRENCIES') ?? DEFAULT_STRIPE_CURRENCIES;
      if (!enabled.includes(chargeCurrency)) {
        throw new BadRequestException(
          `Moeda "${chargeCurrency}" não está habilitada para pagamento`,
        );
      }
    }

    const plan = await this.prisma.plan.findUnique({
      where: { id: planId },
      select: {
        id: true,
        isActive: true,
        name: true,
        priceInCents: true,
        tier: true,
        billingCycle: true,
      },
    });
    if (!plan || !plan.isActive) {
      throw new NotFoundException('Plano não encontrado');
    }

    // Preço por moeda: PlanPrice (sem conversão cambial). Mercado Pago segue em Plan.priceInCents (BRL).
    let baseMinor = plan.priceInCents;
    if (isStripe) {
      const price = await this.prisma.planPrice.findUnique({
        where: { planId_currency: { planId: plan.id, currency: chargeCurrency } },
        select: { amountMinor: true },
      });
      if (!price || price.amountMinor <= 0) {
        throw new BadRequestException(`O plano não tem preço cadastrado em "${chargeCurrency}"`);
      }
      baseMinor = price.amountMinor;
    }

    const frontendUrl = this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';

    // O desconto de indicação incide sobre o preço da moeda (percentual sobre a menor unidade).
    const { finalCents: finalMinor } = await this.referrals.referralDiscountFor(userId, {
      priceInCents: baseMinor,
    });

    const expiresAt = isStripe ? this.checkoutExpiry() : null;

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
        amount: minorToMajor(finalMinor, chargeCurrency),
        amountInMinor: finalMinor,
        currency: chargeCurrency,
        // O webhook do Mercado Pago só ativa se este plano bater com o do external_reference.
        planId: plan.id,
        expiresAt,
        status: 'PENDING',
        ipAddress: ipAddress ?? null,
      },
    });

    const lookupKey = plan.tier ? stripePriceLookupKey(plan.tier, plan.billingCycle) : undefined;
    const provider = this.providerRegistry.resolve(providerName);
    try {
      const result = await provider.createCheckout({
        amount: finalMinor,
        currency: chargeCurrency,
        description: plan.name,
        // 3º segmento = Payment.id local (parseExternalReference aceita 2 ou 3).
        externalReference: `${userId}:${plan.id}:${paymentId}`,
        paymentId,
        userId,
        planId: plan.id,
        ...(expiresAt && { expiresAt }),
        ...(isStripe && lookupKey && { priceLookupKey: lookupKey }),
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
   * Checkout do pacote de posts extras (#557, BR-PAY-021): pagamento único na Stripe, só BRL. O cliente escolhe só o
   * id da oferta; quantidade, validade e valor vêm de `PUBLICATION_PACK_OFFERS` (servidor) e o usuário vem do token.
   * Oferta sem preço aprovado (`priceInMinor` nulo) é recusada. Sem desconto de indicação e sem Price de catálogo: a
   * Stripe cobra o valor avulso do servidor. O crédito só acontece no webhook confirmado.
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
    const { quantity, priceInMinor: amountInMinor, currency, description } = offer;
    const frontendUrl = this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';
    const expiresAt = this.checkoutExpiry();

    // Mesmo desenho do checkout de plano: o Payment nasce PENDING com o IP de origem e `Payment.id` é o número da
    // transação (vai ao provedor e volta no webhook). `planId` fica nulo: pacote não é plano.
    const paymentId = randomUUID();
    await this.prisma.payment.create({
      data: {
        id: paymentId,
        userId,
        provider: STRIPE,
        externalReference: `${PENDING_REFERENCE_PREFIX}${paymentId}`,
        amount: minorToMajor(amountInMinor, currency),
        amountInMinor,
        currency,
        kind: 'PUBLICATION_PACK',
        packQuantity: quantity,
        packOfferId: offer.id,
        expiresAt,
        status: 'PENDING',
        ipAddress: ipAddress ?? null,
      },
    });

    const provider = this.providerRegistry.resolve(STRIPE);
    try {
      const result = await provider.createCheckout({
        amount: amountInMinor,
        currency,
        description,
        externalReference: `${userId}:pack:${paymentId}`,
        paymentId,
        userId,
        expiresAt,
        successUrl: `${frontendUrl}/bots?pack=success`,
        failureUrl: `${frontendUrl}/bots?pack=cancel`,
      });
      return { ...result, transactionId: paymentId };
    } catch (error) {
      await this.prisma.payment.update({ where: { id: paymentId }, data: { status: 'FAILED' } });
      throw error;
    }
  }

  // Prazo do checkout Stripe: TTL configurado (30 min a 24 h) + folga, sempre dentro do teto de 24 h.
  private checkoutExpiry(now: number = Date.now()): Date {
    const ttlMinutes =
      this.configService.get<number>('STRIPE_CHECKOUT_TTL_MINUTES') ?? DEFAULT_CHECKOUT_TTL_MINUTES;
    const ttlMs = Math.min(
      ttlMinutes * MINUTE_MS + CHECKOUT_EXPIRY_MARGIN_MS,
      STRIPE_MAX_CHECKOUT_MS,
    );
    return new Date(now + ttlMs);
  }

  /**
   * Webhook da Stripe: `parseWebhookEvent` verifica a assinatura (e a tolerância de timestamp) e normaliza o
   * evento ANTES de qualquer leitura de banco. Depois, mesmo desenho do Mercado Pago: `WebhookEvent` RECEBIDO
   * antes dos efeitos (chave `(provider, event.id)`), claim atômico e efeitos na mesma transação; falha deixa
   * o evento FAILED (só `event.id`/`type` e a mensagem truncada, nunca o payload) e devolve erro para a Stripe
   * reentregar. Nada vindo do payload é confiado: valor e moeda são conferidos contra o `Payment` gravado.
   */
  async handleStripeWebhook(rawBody: Buffer, signature: string | undefined) {
    const provider = this.providerRegistry.resolve(STRIPE);
    const event = await provider.parseWebhookEvent({
      rawBody,
      headers: { 'stripe-signature': signature ?? '' },
      query: {},
    });

    if (event.status === 'IGNORED' && !this.isAuditedIgnore(event)) {
      return { received: true, duplicate: false };
    }

    const record = await this.prisma.webhookEvent.upsert({
      where: {
        provider_externalEventId: { provider: STRIPE, externalEventId: event.externalEventId },
      },
      create: {
        provider: STRIPE,
        externalEventId: event.externalEventId,
        status: 'RECEIVED',
        attempts: 1,
      },
      update: { attempts: { increment: 1 } },
    });
    if (record.status === 'PROCESSED' || record.status === 'IGNORED') {
      return { received: true, duplicate: true };
    }

    try {
      const applied = await this.prisma.$transaction(async (tx) => {
        const claim = await tx.webhookEvent.updateMany({
          where: { id: record.id, status: { not: 'PROCESSED' } },
          data: { status: 'PROCESSED', processedAt: new Date(), lastError: null },
        });
        if (claim.count === 0) {
          return null;
        }
        return { confirmation: await this.applyStripeEvent(tx, event) };
      });
      if (applied?.confirmation) {
        // Depois do commit, para nunca avisar de um pagamento que a transação desfez.
        await this.notifyPaymentConfirmed(applied.confirmation);
      }
      return { received: true, duplicate: !applied };
    } catch (error) {
      await this.markWebhookEventFailed(record.id, error);
      // Só id e tipo no log: o payload e dados pessoais nunca entram.
      this.logger.warn(
        `Webhook Stripe ${event.externalEventId} (${event.eventType}) falhou: ${this.errorMessage(error)}`,
      );
      throw error;
    }
  }

  private isAuditedIgnore(event: NormalizedPaymentEvent): boolean {
    return (
      !!event.ignoredReason &&
      AUDITED_IGNORED_PREFIXES.some((prefix) => event.ignoredReason?.startsWith(prefix))
    );
  }

  private async applyStripeEvent(
    tx: Prisma.TransactionClient,
    event: NormalizedPaymentEvent,
  ): Promise<PaymentConfirmedNotice | undefined> {
    switch (event.status) {
      case 'CONFIRMED':
        return this.applyStripeConfirmed(tx, event);
      case 'FAILED':
        await this.markStripePayment(tx, event, 'PENDING', 'FAILED');
        return undefined;
      case 'EXPIRED':
        await this.markStripePayment(tx, event, 'PENDING', 'EXPIRED');
        return undefined;
      case 'REVERSED':
        await this.applyStripeReversed(tx, event);
        return undefined;
      case 'RESTORED':
        await this.applyStripeRestored(tx, event);
        return undefined;
      case 'IGNORED':
        await this.auditStripeIgnored(tx, event);
        return undefined;
    }
  }

  /** Localiza o `Payment` da Stripe: por `Payment.id` (metadata) ou, nos charges/disputas, pelo payment_intent. */
  private async findStripePayment(tx: Prisma.TransactionClient, event: NormalizedPaymentEvent) {
    const legacy = this.parseExternalReference(event.externalReference);
    const paymentId = event.paymentId ?? legacy?.checkoutPaymentId;
    let local = paymentId ? await tx.payment.findUnique({ where: { id: paymentId } }) : null;
    if (!local && event.providerPaymentIntentId) {
      local = await tx.payment.findFirst({
        where: { providerPaymentIntentId: event.providerPaymentIntentId, provider: STRIPE },
      });
    }
    if (!local || local.provider !== STRIPE) {
      return null;
    }
    // Referência composta de sessões antigas: o usuário dela tem de ser o dono do Payment.
    if (legacy && local.userId !== legacy.userId) {
      return null;
    }
    return local;
  }

  private async auditUnmatched(
    tx: Prisma.TransactionClient,
    event: NormalizedPaymentEvent,
    userId?: string,
  ) {
    // Sem userId vindo do payload: a referência não é confiável (mesmo cuidado do Mercado Pago).
    await tx.auditLog.create({
      data: {
        action: 'PAYMENT_UNMATCHED_REFERENCE',
        entity: 'Payment',
        entityId: event.paymentExternalReference,
        userId,
      },
    });
  }

  private async applyStripeConfirmed(
    tx: Prisma.TransactionClient,
    event: NormalizedPaymentEvent,
  ): Promise<PaymentConfirmedNotice | undefined> {
    const local = await this.findStripePayment(tx, event);
    if (!local || !local.userId) {
      await this.auditUnmatched(tx, event);
      return;
    }
    if (local.status === 'CONFIRMED' || local.status === 'REFUNDED') {
      // Já confirmado (ex.: `completed` e depois `async_payment_succeeded`) ou já revertido: sem reativar.
      return;
    }

    // Valor e moeda do evento contra o que foi gravado no checkout; nada do payload é confiado.
    if (event.amountInMinor !== local.amountInMinor || event.currency !== local.currency) {
      await tx.payment.updateMany({
        where: { id: local.id, status: { in: CONFIRMABLE_STATUSES } },
        data: { status: 'FAILED' },
      });
      await tx.auditLog.create({
        data: {
          action: 'PAYMENT_AMOUNT_MISMATCH',
          entity: 'Payment',
          entityId: event.paymentExternalReference,
          userId: local.userId,
        },
      });
      return;
    }

    if (local.kind === 'PUBLICATION_PACK') {
      await this.confirmStripePack(tx, event, local);
      return;
    }

    const legacy = this.parseExternalReference(event.externalReference);
    const planId = local.planId ?? legacy?.planId;
    const plan = planId ? await tx.plan.findUnique({ where: { id: planId } }) : null;
    if (!plan) {
      await this.auditUnmatched(tx, event, local.userId);
      return;
    }

    // Consultado ANTES do upsert para distinguir troca de plano de primeira assinatura/renovação
    // (spec.md, "Mudança de plano é distinguida..."); nunca lido do evento.
    const previousSubscription = await tx.subscription.findUnique({
      where: { userId: local.userId },
      select: { planId: true, expiresAt: true },
    });

    const startedAt = new Date();
    const { periodStart, expiresAt } = renewalPeriod(previousSubscription, plan, startedAt);
    const period = {
      currentPeriodStart: periodStart,
      currentPeriodEnd: expiresAt,
      provider: STRIPE,
    };

    // Trava a assinatura antes do pagamento (mesma ordem dos demais fluxos: sem deadlock).
    await tx.subscription.upsert({
      where: { userId: local.userId },
      update: { planId: plan.id, status: 'ACTIVE', startedAt, expiresAt, ...period },
      create: {
        userId: local.userId,
        planId: plan.id,
        status: 'ACTIVE',
        startedAt,
        expiresAt,
        ...period,
      },
    });

    // CONFIRMED vence EXPIRED/FAILED (corrida com a expiração, nova tentativa de cartão).
    await tx.payment.updateMany({
      where: { id: local.id, status: { in: CONFIRMABLE_STATUSES } },
      data: {
        status: 'CONFIRMED',
        confirmedAt: startedAt,
        externalReference: event.paymentExternalReference,
        providerPaymentIntentId: event.providerPaymentIntentId,
        planId: plan.id,
        periodStart,
        periodEnd: expiresAt,
      },
    });

    await tx.auditLog.create({
      data: {
        action: 'PAYMENT_CONFIRMED',
        entity: 'Subscription',
        entityId: local.userId,
        userId: local.userId,
      },
    });

    // O e-mail sai DEPOIS do commit (quem chama), nunca de dentro da transação.
    return {
      userId: local.userId,
      paymentId: local.id,
      amount: minorToMajor(event.amountInMinor, local.currency),
      currency: local.currency,
      plan,
      previousPlanId: previousSubscription?.planId,
      paymentDate: startedAt,
      provider: STRIPE,
    };
  }

  /**
   * Pacote de posts extras confirmado (BR-PAY-021). Só credita saldo: nunca toca em assinatura, plano nem indicação.
   * A transição para CONFIRMED é o claim: só quem a faz credita, e o crédito ainda é idempotente por `paymentId`.
   * A quantidade é a gravada pelo servidor no checkout, nunca a do evento.
   */
  private async confirmStripePack(
    tx: Prisma.TransactionClient,
    event: NormalizedPaymentEvent,
    local: {
      id: string;
      userId: string | null;
      packQuantity: number | null;
      packOfferId: string | null;
    },
  ) {
    // A validade vem da oferta gravada na linha (servidor), nunca de metadado do evento. Oferta desconhecida ou
    // sem quantidade: não credita e deixa o rastro (sem reentrega infinita).
    const offer = getPublicationPackOffer(local.packOfferId);
    if (!local.userId || !offer || !local.packQuantity || local.packQuantity <= 0) {
      await this.auditUnmatched(tx, event, local.userId ?? undefined);
      return;
    }
    const confirmedAt = new Date();
    const claimed = await tx.payment.updateMany({
      where: { id: local.id, status: { in: CONFIRMABLE_STATUSES } },
      data: {
        status: 'CONFIRMED',
        confirmedAt,
        externalReference: event.paymentExternalReference,
        providerPaymentIntentId: event.providerPaymentIntentId,
      },
    });
    if (claimed.count === 0) {
      return;
    }
    await tx.auditLog.create({
      data: {
        action: 'PUBLICATION_PACK_GRANTED',
        entity: 'Payment',
        entityId: local.id,
        userId: local.userId,
      },
    });
    await grantPublicationPack(tx, {
      userId: local.userId,
      quantity: local.packQuantity,
      paymentId: local.id,
      validity: offer.validity,
      now: confirmedAt,
    });
  }

  /**
   * Estorno total ou disputa aberta de um pacote: o pagamento vira REFUNDED e o saldo RESTANTE é zerado; o que o
   * usuário já publicou não volta. Não toca em assinatura nem em plano (BR-PAY-021).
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
   * Disputa ganha de um pacote (BR-PAY-021): o pagamento volta a CONFIRMED e o saldo que a revogação guardou é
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

  // FAILED/EXPIRED: só mexem no Payment ainda PENDING; nunca ativam nem revogam assinatura.
  private async markStripePayment(
    tx: Prisma.TransactionClient,
    event: NormalizedPaymentEvent,
    from: 'PENDING',
    to: 'FAILED' | 'EXPIRED',
  ) {
    const local = await this.findStripePayment(tx, event);
    if (!local) {
      return;
    }
    await tx.payment.updateMany({ where: { id: local.id, status: from }, data: { status: to } });
  }

  private async applyStripeReversed(tx: Prisma.TransactionClient, event: NormalizedPaymentEvent) {
    const local = await this.findStripePayment(tx, event);
    if (!local) {
      // Cobrança que não é de um checkout nosso (ou sem payment_intent): auditável, sem reentrega infinita.
      await this.auditUnmatched(tx, event);
      return;
    }
    if (local.status === 'PENDING' || local.status === 'EXPIRED' || local.status === 'FAILED') {
      // Fora de ordem: o estorno chegou antes da confirmação. Erro controlado: o evento fica FAILED e a Stripe
      // reentrega depois (CONFIRMED já gravado), em vez de perder o estorno.
      throw new ServiceUnavailableException(
        'Estorno recebido antes da confirmação do pagamento; aguardando reentrega',
      );
    }
    if (local.kind === 'PUBLICATION_PACK') {
      await this.applyPackReversed(tx, local, event.reversalKind ?? 'refunded');
      return;
    }
    await this.applyReversedPayment(tx, {
      externalReference: local.externalReference,
      planId: local.planId,
      kind: event.reversalKind ?? 'refunded',
    });
  }

  /**
   * Disputa encerrada a favor do lojista: devolve o acesso revogado na abertura. Só age em Payment REFUNDED por
   * `PAYMENT_CHARGED_BACK` (um reembolso de verdade nunca é restaurado) e só se não houver pagamento
   * confirmado mais recente sustentando outro plano.
   */
  private async applyStripeRestored(tx: Prisma.TransactionClient, event: NormalizedPaymentEvent) {
    const local = await this.findStripePayment(tx, event);
    if (!local) {
      await this.auditUnmatched(tx, event);
      return;
    }
    if (local.status !== 'REFUNDED' || !local.userId) {
      return;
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
      return;
    }
    if (local.kind === 'PUBLICATION_PACK') {
      await this.restorePackAfterDispute(tx, local);
      return;
    }

    await tx.$queryRaw`SELECT 1 FROM "Subscription" WHERE "userId" = ${local.userId} FOR UPDATE`;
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
        userId: local.userId,
      },
    });

    if (await this.hasNewerConfirmedPayment(tx, local)) {
      return;
    }
    const plan = local.planId ? await tx.plan.findUnique({ where: { id: local.planId } }) : null;
    if (!plan) {
      return;
    }
    const startedAt = local.confirmedAt ?? local.createdAt;
    const expiresAt = new Date(startedAt);
    expiresAt.setDate(expiresAt.getDate() + (plan.billingCycle === 'YEARLY' ? 365 : 30));
    if (expiresAt.getTime() <= Date.now()) {
      return; // O período pago já acabou: nada a devolver (o pagamento volta a CONFIRMED só no histórico).
    }
    const period = { currentPeriodStart: startedAt, currentPeriodEnd: expiresAt };
    await tx.subscription.upsert({
      where: { userId: local.userId },
      update: { planId: plan.id, status: 'ACTIVE', startedAt, expiresAt, ...period },
      create: {
        userId: local.userId,
        planId: plan.id,
        status: 'ACTIVE',
        startedAt,
        expiresAt,
        ...period,
      },
    });
  }

  // IGNORED que merece rastro: reembolso parcial e disputa perdida (já revogada na abertura).
  private async auditStripeIgnored(tx: Prisma.TransactionClient, event: NormalizedPaymentEvent) {
    const local = await this.findStripePayment(tx, event);
    const action = event.ignoredReason?.startsWith('partial_refund')
      ? 'PAYMENT_PARTIAL_REFUND'
      : 'PAYMENT_DISPUTE_LOST';
    await tx.auditLog.create({
      data: {
        action,
        entity: 'Payment',
        entityId:
          local?.externalReference ?? event.providerPaymentIntentId ?? event.externalEventId,
        userId: local?.userId ?? undefined,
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

    // Consultado ANTES do upsert, mesmo motivo do caminho Stripe (ver acima).
    const previousSubscription = await tx.subscription.findUnique({
      where: { userId: reference.userId },
      select: { planId: true, expiresAt: true },
    });

    const startedAt = new Date();
    const { periodStart, expiresAt } = renewalPeriod(previousSubscription, plan, startedAt);
    const period = {
      currentPeriodStart: periodStart,
      currentPeriodEnd: expiresAt,
      provider: PROVIDER,
    };

    await tx.subscription.upsert({
      where: { userId: reference.userId },
      update: { planId: plan.id, status: 'ACTIVE', startedAt, expiresAt, ...period },
      create: {
        userId: reference.userId,
        planId: plan.id,
        status: 'ACTIVE',
        startedAt,
        expiresAt,
        ...period,
      },
    });

    const savedPayment = await this.promotePendingPayment(tx, {
      pendingId: pending.id,
      externalReference,
      amount: payment.transaction_amount,
      amountInMinor: paidCents,
      periodStart,
      periodEnd: expiresAt,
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
      confirmation: {
        userId: reference.userId,
        paymentId: savedPayment.id,
        amount: payment.transaction_amount,
        currency: MERCADOPAGO_CURRENCY,
        plan,
        previousPlanId: previousSubscription?.planId,
        paymentDate: startedAt,
        provider: PROVIDER,
      },
      conversion: {
        userId: reference.userId,
        paymentId: savedPayment.id,
        planId: plan.id,
        planPriceInCents: plan.priceInCents,
        paidCents,
      },
    };
  }

  /**
   * Único ponto que decide entre `billing.payment-approved` e `billing.plan-changed`
   * (planId anterior vs. novo, já consultado antes do upsert pelos dois caminhos de
   * ativação) e dispara o e-mail — nunca duplicado entre Mercado Pago e Stripe.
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
      currency: params.currency,
      planName: params.plan.name,
      billingCycle: params.plan.billingCycle,
      provider: params.provider === STRIPE ? 'stripe' : 'mercadopago',
      paymentDate: params.paymentDate,
    });
  }

  /**
   * `billing.payment-failed` — só Mercado Pago (`fetchRealPayment` entrega `status` real);
   * nenhum campo de cartão existe no shape de `MercadoPagoPayment`, nada a vazar.
   */
  private async sendPaymentFailedNotification(payment: MercadoPagoPayment) {
    try {
      await this.sendPaymentFailedEmail(payment);
    } catch (error) {
      this.logger.error(`Falha ao avisar pagamento recusado: ${this.errorMessage(error)}`);
    }
  }

  private async sendPaymentFailedEmail(payment: MercadoPagoPayment) {
    const reference = this.parseExternalReference(payment.external_reference);
    if (!reference) {
      return;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: reference.userId },
      select: { email: true },
    });
    if (!user) {
      return;
    }

    await this.mailService.sendPaymentFailedEmail({
      to: user.email,
      userId: reference.userId,
      mercadoPagoPaymentId: String(payment.id),
      status: payment.status === 'cancelled' ? 'cancelled' : 'rejected',
    });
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
    { externalReference, planId, kind }: ReversalInput,
  ): Promise<TerminalOutcome> {
    const local = await tx.payment.findUnique({ where: { externalReference } });
    if (!local || local.status !== 'CONFIRMED' || local.kind === 'PUBLICATION_PACK') {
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
        action: kind === 'refunded' ? 'PAYMENT_REFUNDED' : 'PAYMENT_CHARGED_BACK',
        entity: 'Payment',
        entityId: externalReference,
        userId: local.userId ?? undefined,
      },
    });

    if (!local.userId) {
      return {};
    }

    if (await this.hasNewerConfirmedPayment(tx, local)) {
      return {};
    }

    const soldPlanId = planId ?? local.planId;
    const subscription = await tx.subscription.findUnique({
      where: { userId: local.userId },
      select: { planId: true },
    });
    if (soldPlanId && subscription && subscription.planId !== soldPlanId) {
      return {};
    }

    await this.planAccess.revokePaidPlan(local.userId, tx);
    return {};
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

  // Reversão já processada (refunded/charged_back) para este pagamento do provedor, mesmo
  // que sem efeito local (o `refunded` rodou antes de o Payment existir).
  private async hasProcessedReversal(tx: Prisma.TransactionClient, providerPaymentId: number) {
    const reversal = await tx.webhookEvent.findFirst({
      where: {
        provider: PROVIDER,
        externalEventId: {
          in: [`${providerPaymentId}:refunded`, `${providerPaymentId}:charged_back`],
        },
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
    input: {
      pendingId: string;
      externalReference: string;
      amount: number;
      amountInMinor: number;
      periodStart?: Date;
      periodEnd?: Date;
    },
  ) {
    return db.payment.update({
      where: { id: input.pendingId },
      data: {
        externalReference: input.externalReference,
        amount: input.amount,
        amountInMinor: input.amountInMinor,
        currency: MERCADOPAGO_CURRENCY,
        status: 'CONFIRMED',
        confirmedAt: new Date(),
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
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
      amountInMinor: number;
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
          amountInMinor: input.amountInMinor,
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
        amountInMinor: input.amountInMinor,
        currency: MERCADOPAGO_CURRENCY,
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
