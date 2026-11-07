import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ReferralsService } from '../referrals/referrals.service';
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
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly referrals: ReferralsService,
    private readonly mercadoPagoProvider: MercadoPagoProvider,
    private readonly providerRegistry: PaymentProviderRegistry,
    private readonly cache: CacheService,
  ) {}

  async handleMercadoPagoWebhook(params: MercadoPagoWebhookParams) {
    // Lança 503/401 conforme o caso (comportamento preservado byte a byte: ver
    // `MercadoPagoProvider.verifySignature`, extraído sem mudar nada aqui).
    this.mercadoPagoProvider.verifySignature({
      xSignature: params.xSignature,
      xRequestId: params.xRequestId,
      dataId: params.dataId,
    });

    // Idempotência: notificação já processada não é reprocessada.
    const alreadyProcessed = await this.prisma.webhookEvent.findUnique({
      where: {
        provider_externalEventId: {
          provider: PROVIDER,
          externalEventId: params.dataId,
        },
      },
    });
    if (alreadyProcessed) {
      return { received: true, duplicate: true };
    }

    // Nunca confiamos no corpo do webhook para saber o status — ele só
    // diz QUAL pagamento consultar. A verdade vem da API do Mercado Pago.
    const payment = await this.mercadoPagoProvider.fetchRealPayment(params.dataId);

    if (payment.status === 'approved') {
      await this.activateSubscriptionFromPayment(payment);
    }

    await this.prisma.webhookEvent.create({
      data: { provider: PROVIDER, externalEventId: params.dataId },
    });

    return { received: true, duplicate: false };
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

    const provider = this.providerRegistry.resolve(providerName);
    const result = await provider.createCheckout({
      amount: finalCents,
      // Para o Mercado Pago, este campo é ignorado de propósito (sempre cobra em
      // BRL) — mantido explícito por ser parte do contrato comum `PaymentProvider`.
      currency: currency ?? 'brl',
      description: plan.name,
      externalReference: `${userId}:${plan.id}`,
      successUrl: `${frontendUrl}/settings/billing?status=success`,
      failureUrl: `${frontendUrl}/settings/billing?status=failure`,
      pendingUrl: `${frontendUrl}/settings/billing?status=pending`,
    });

    return result;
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

    await this.prisma.webhookEvent.create({
      data: { provider: STRIPE, externalEventId: event.externalEventId },
    });

    return { received: true, duplicate: false };
  }

  /**
   * Caminho de ativação para providers que já entregam o evento normalizado
   * (hoje só a Stripe). Não reaproveita `activateSubscriptionFromPayment` (lógica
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

    await this.prisma.payment.upsert({
      where: { externalReference: event.paymentExternalReference },
      update: { status: 'CONFIRMED' },
      create: {
        userId: reference.userId,
        provider: STRIPE,
        externalReference: event.paymentExternalReference,
        amount: event.amount,
        status: 'CONFIRMED',
      },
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

  private async activateSubscriptionFromPayment(payment: MercadoPagoPayment) {
    const reference = this.parseExternalReference(payment.external_reference);
    if (!reference) {
      return;
    }

    const plan = await this.prisma.plan.findUnique({
      where: { id: reference.planId },
    });
    if (!plan) {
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

    const savedPayment = await this.prisma.payment.upsert({
      where: { externalReference: String(payment.id) },
      update: { status: 'CONFIRMED' },
      create: {
        userId: reference.userId,
        provider: PROVIDER,
        externalReference: String(payment.id),
        amount: payment.transaction_amount,
        status: 'CONFIRMED',
      },
    });

    await this.referrals.recordConversion({
      userId: reference.userId,
      paymentId: savedPayment.id,
      planId: plan.id,
      planPriceInCents: plan.priceInCents,
      paidCents: Math.round(payment.transaction_amount * 100),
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

  // Convenção própria: ao criar a preferência de pagamento (fora do escopo
  // deste passo), external_reference deve ser "<userId>:<planId>".
  private parseExternalReference(
    reference?: string | null,
  ): { userId: string; planId: string } | null {
    if (!reference) {
      return null;
    }
    const [userId, planId] = reference.split(':');
    if (!userId || !planId) {
      return null;
    }
    return { userId, planId };
  }
}
