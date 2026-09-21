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

  /**
   * Assina automaticamente o plano FREE pra uma conta recém-criada, pra ela
   * conseguir usar a plataforma sem precisar pagar antes de experimentar.
   * Não faz nada se o plano FREE não estiver cadastrado (ex.: seed não
   * rodado) — assinatura fica ausente, igual ao comportamento anterior.
   */
  async assignFreePlan(userId: string): Promise<void> {
    const freePlan = await this.prisma.plan.findFirst({
      where: { tier: 'FREE', isActive: true },
      select: { id: true },
    });
    if (!freePlan) {
      return;
    }

    await this.prisma.subscription.upsert({
      where: { userId },
      update: {},
      create: {
        userId,
        planId: freePlan.id,
        status: 'ACTIVE',
        startedAt: new Date(),
      },
    });
  }

  /**
   * Checagem compartilhada por qualquer fluxo que dispare uma automação
   * (campanhas, sales posts): conta desativada nunca pode disparar
   * publicações, mesmo com assinatura/plano em dia.
   */
  async assertUserActive(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isActive: true },
    });

    if (!user?.isActive) {
      throw new ForbiddenException('Usuário inativo');
    }
  }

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
      throw new ForbiddenException('Assinatura ativa necessária para gerar links de afiliado');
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

  /**
   * Chamado sempre que um SalesPost novo vai ser criado (post manual em
   * SalesPostsService.create, ou execução de campanha em
   * CampaignsService.runOnce) — único ponto central que limita o VOLUME de
   * publicações por mês, já que o intervalo mínimo de uma campanha só limita
   * a frequência, não quantas publicações no total ela gera no mês.
   */
  async assertCanPublish(userId: string): Promise<void> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxPublicationsPerMonth: true } },
      },
    });

    if (!isSubscriptionValid(subscription)) {
      throw new ForbiddenException('Assinatura ativa necessária para publicar automações');
    }

    const limit = subscription?.plan.maxPublicationsPerMonth;
    if (limit == null) {
      return;
    }

    const usedThisMonth = await this.prisma.salesPost.count({
      where: { userId, createdAt: { gte: startOfCurrentMonth() } },
    });

    if (usedThisMonth >= limit) {
      throw new ForbiddenException(`Limite de ${limit} publicações por mês do seu plano atingido`);
    }
  }
}
