import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ReferralsService } from '../referrals/referrals.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { verifyMercadoPagoSignature } from './utils/verify-mercadopago-signature';

interface MercadoPagoWebhookParams {
  dataId: string;
  xSignature: string;
  xRequestId: string;
}

interface MercadoPagoPayment {
  id: number;
  status: string;
  transaction_amount: number;
  external_reference?: string | null;
}

interface MercadoPagoPreference {
  id: string;
  init_point: string;
  sandbox_init_point: string;
}

const PROVIDER = 'mercadopago';

// O unit_price (com desconto) fica gravado na preferência; validade curta evita
// reaproveitar o mesmo init_point com desconto em compras futuras.
const PREFERENCE_TTL_MS = 60 * 60 * 1000;
// Tolerância a relógio adiantado: o Mercado Pago rejeita from no futuro.
const PREFERENCE_CLOCK_SKEW_MS = 60 * 1000;

// Formato do Checkout Pro: ISO 8601 com offset (yyyy-MM-ddTHH:mm:ss.SSS+00:00).
const toMercadoPagoDate = (date: Date) => date.toISOString().replace('Z', '+00:00');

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

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly referrals: ReferralsService,
  ) {}

  async handleMercadoPagoWebhook(params: MercadoPagoWebhookParams) {
    const secret = this.configService.get<string>('MERCADOPAGO_WEBHOOK_SECRET');
    if (!secret) {
      throw new ServiceUnavailableException(
        'Webhook do Mercado Pago não configurado (falta MERCADOPAGO_WEBHOOK_SECRET)',
      );
    }

    const isValid = verifyMercadoPagoSignature({
      xSignature: params.xSignature,
      xRequestId: params.xRequestId,
      dataId: params.dataId,
      secret,
    });

    if (!isValid) {
      throw new UnauthorizedException('Assinatura do webhook inválida');
    }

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
    const payment = await this.fetchRealPayment(params.dataId);

    if (payment.status === 'approved') {
      await this.activateSubscriptionFromPayment(payment);
    }

    await this.prisma.webhookEvent.create({
      data: { provider: PROVIDER, externalEventId: params.dataId },
    });

    return { received: true, duplicate: false };
  }

  async listPlans() {
    return this.prisma.plan.findMany({
      where: { isActive: true },
      select: PLAN_SELECT,
      orderBy: [{ tier: 'asc' }, { billingCycle: 'asc' }],
    });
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

  async createCheckout(userId: string, planId: string) {
    const plan = await this.prisma.plan.findUnique({
      where: { id: planId },
      select: { id: true, isActive: true, name: true, priceInCents: true },
    });
    if (!plan || !plan.isActive) {
      throw new NotFoundException('Plano não encontrado');
    }

    const accessToken = this.configService.get<string>('MERCADOPAGO_ACCESS_TOKEN');
    if (!accessToken) {
      throw new ServiceUnavailableException(
        'MERCADOPAGO_ACCESS_TOKEN não configurado — checkout indisponível',
      );
    }

    const frontendUrl = this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';
    const apiBaseUrl = this.configService.get<string>('API_BASE_URL') ?? 'http://localhost:3001';

    const { finalCents } = await this.referrals.referralDiscountFor(userId, plan);

    const now = Date.now();
    const preference = await this.createPreference(accessToken, {
      items: [
        {
          title: plan.name,
          quantity: 1,
          unit_price: finalCents / 100,
          currency_id: 'BRL',
        },
      ],
      external_reference: `${userId}:${plan.id}`,
      back_urls: {
        success: `${frontendUrl}/settings/billing?status=success`,
        failure: `${frontendUrl}/settings/billing?status=failure`,
        pending: `${frontendUrl}/settings/billing?status=pending`,
      },
      expires: true,
      expiration_date_from: toMercadoPagoDate(new Date(now - PREFERENCE_CLOCK_SKEW_MS)),
      expiration_date_to: toMercadoPagoDate(new Date(now + PREFERENCE_TTL_MS)),
      auto_return: 'approved',
      notification_url: `${apiBaseUrl}/api/v1/payments/webhooks/mercadopago`,
    });

    return { checkoutUrl: preference.init_point };
  }

  private async createPreference(
    accessToken: string,
    body: Record<string, unknown>,
  ): Promise<MercadoPagoPreference> {
    const response = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw new BadRequestException('Não foi possível criar o checkout no Mercado Pago');
    }

    return response.json() as Promise<MercadoPagoPreference>;
  }

  private async fetchRealPayment(paymentId: string): Promise<MercadoPagoPayment> {
    const accessToken = this.configService.get<string>('MERCADOPAGO_ACCESS_TOKEN');
    if (!accessToken) {
      throw new ServiceUnavailableException(
        'MERCADOPAGO_ACCESS_TOKEN não configurado — não é possível confirmar o pagamento com o Mercado Pago',
      );
    }

    const response = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      throw new BadRequestException(
        'Não foi possível consultar o pagamento na API do Mercado Pago',
      );
    }

    return response.json() as Promise<MercadoPagoPayment>;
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
