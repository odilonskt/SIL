import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

interface SubscriptionValidity {
  status: string;
  expiresAt: Date | null;
}

function isSubscriptionValid(subscription: SubscriptionValidity | null): boolean {
  if (!subscription || subscription.status !== 'ACTIVE') {
    return false;
  }
  return !subscription.expiresAt || subscription.expiresAt > new Date();
}

function startOfCurrentMonth(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

@Injectable()
export class PlanAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async hasApiAccess(userId: string): Promise<boolean> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { apiEnabled: true } },
      },
    });

    return isSubscriptionValid(subscription) && !!subscription?.plan.apiEnabled;
  }

  async assertCanGenerateAffiliateLink(userId: string): Promise<void> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxAffiliateLinksPerMonth: true } },
      },
    });

    if (!isSubscriptionValid(subscription)) {
      throw new ForbiddenException(
        'Assinatura ativa necessária para gerar links de afiliado',
      );
    }

    const limit = subscription?.plan.maxAffiliateLinksPerMonth;
    if (limit == null) {
      return;
    }

    const usedThisMonth = await this.prisma.affiliateLink.count({
      where: { userId, createdAt: { gte: startOfCurrentMonth() } },
    });

    if (usedThisMonth >= limit) {
      throw new ForbiddenException(
        `Limite de ${limit} links de afiliado por mês do seu plano atingido`,
      );
    }
  }
}
