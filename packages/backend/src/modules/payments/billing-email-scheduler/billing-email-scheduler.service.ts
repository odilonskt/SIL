import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from '../../shared/mail/mail.service';
import { PrismaService } from '../../shared/prisma/prisma.service';

const DAY_MS = 24 * 60 * 60_000;
const DEFAULT_WARNING_DAYS = 3;

const SUBSCRIPTION_SELECT = {
  userId: true,
  expiresAt: true,
  plan: { select: { name: true } },
  user: { select: { email: true } },
} as const;

/**
 * Só leitura: decide quem avisar sobre vencimento de assinatura. NUNCA escreve em
 * `Subscription` — a expiração de acesso já é decidida por `PlanAccessService` comparando
 * `expiresAt`, independente deste job (ver design.md, "Por que não reaproveitar
 * assertUserActive/isSubscriptionValid").
 */
@Injectable()
export class BillingEmailSchedulerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly mailService: MailService,
  ) {}

  async run() {
    const warningDays =
      this.config.get<number>('BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS') ?? DEFAULT_WARNING_DAYS;
    const now = new Date();
    // Janelas de 1 dia, uma por execução diária: cada assinatura cai em UMA só execução, então o aviso sai
    // uma vez. A dedupe do jobId na fila (só 200 jobs concluídos retidos) não basta: depois disso o mesmo
    // aviso sairia de novo nos dias seguintes da janela.
    // shortcut: se o job falhar um dia inteiro, quem caiu nessa janela não é avisado; só reenviar à mão.
    const warningWindowStart = new Date(now.getTime() + (warningDays - 1) * DAY_MS);
    const warningWindowEnd = new Date(now.getTime() + warningDays * DAY_MS);
    const expiredWindowStart = new Date(now.getTime() - DAY_MS);

    const [expiring, expired] = await Promise.all([
      this.prisma.subscription.findMany({
        where: {
          status: 'ACTIVE',
          expiresAt: { gte: warningWindowStart, lt: warningWindowEnd },
          cancelAtPeriodEnd: false, // quem cancelou não recebe pedido de renovação
        },
        select: SUBSCRIPTION_SELECT,
      }),
      this.prisma.subscription.findMany({
        where: {
          status: 'ACTIVE',
          expiresAt: { lt: now, gte: expiredWindowStart },
          cancelAtPeriodEnd: false,
        },
        select: SUBSCRIPTION_SELECT,
      }),
    ]);

    await Promise.all([
      ...expiring.map((subscription) =>
        this.mailService.sendSubscriptionExpiringEmail({
          to: subscription.user.email,
          userId: subscription.userId,
          planName: subscription.plan.name,
          // A própria query filtra expiresAt não-nulo (gte/lte excluem null); nunca chega
          // aqui nulo na prática, só o tipo gerado pelo Prisma (`DateTime?`) não sabe disso.
          expiresAt: subscription.expiresAt as Date,
        }),
      ),
      ...expired.map((subscription) =>
        this.mailService.sendSubscriptionExpiredEmail({
          to: subscription.user.email,
          userId: subscription.userId,
          planName: subscription.plan.name,
          expiresAt: subscription.expiresAt as Date,
        }),
      ),
    ]);

    return { expiring: expiring.length, expired: expired.length };
  }
}
