import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';

const DAY_MS = 24 * 60 * 60 * 1000;

// Sem `days` = histórico completo (comportamento anterior); com `days` = createdAt >= agora - N dias.
const sinceDays = (days?: number) =>
  days === undefined ? {} : { createdAt: { gte: new Date(Date.now() - days * DAY_MS) } };

@Injectable()
export class AnalyticsService {
  constructor(private prisma: PrismaService) {}

  async getDashboardStats() {
    const [
      totalUsers,
      totalActiveUsers,
      totalProducts,
      totalFeedbacks,
      totalCategories,
      totalLikes,
      totalViews,
      avgRating,
      recentUsers,
      recentProducts,
      topProducts,
      feedbackByDate,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { isActive: true } }),
      this.prisma.product.count(),
      this.prisma.feedback.count(),
      this.prisma.category.count(),
      this.prisma.feedbackLike.count(),
      this.prisma.productViewLog.count(),
      this.prisma.feedback.aggregate({ _avg: { rating: true } }),
      this.prisma.user.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
      }),
      this.prisma.product.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        include: {
          category: true,
          _count: {
            select: { feedbacks: true, views: true },
          },
        },
      }),
      this.prisma.product.findMany({
        take: 5,
        orderBy: {
          feedbacks: {
            _count: 'desc',
          },
        },
        include: {
          _count: {
            select: { feedbacks: true, views: true },
          },
          category: true,
        },
      }),
      this.getFeedbackTrend(),
    ]);

    return {
      totals: {
        users: totalUsers,
        activeUsers: totalActiveUsers,
        products: totalProducts,
        feedbacks: totalFeedbacks,
        categories: totalCategories,
        likes: totalLikes,
        views: totalViews,
        averageRating: avgRating._avg.rating,
      },
      recent: {
        users: recentUsers,
        products: recentProducts,
      },
      topProducts,
      feedbackTrend: feedbackByDate,
    };
  }

  // Com `days`: links e campanhas CRIADOS na janela e cliques humanos na janela;
  // activeCampaigns é um retrato atual e não é janelado.
  async getUserStats(userId: string, days?: number) {
    const since = sinceDays(days);
    const [totalLinks, totalClicks, totalCampaigns, activeCampaigns] = await Promise.all([
      this.prisma.affiliateLink.count({
        where: { userId, ...since },
      }),
      this.prisma.affiliateLinkClick.count({
        where: {
          affiliateLink: { userId },
          isBot: false,
          ...since,
        },
      }),
      this.prisma.campaign.count({
        where: { userId, ...since },
      }),
      this.prisma.campaign.count({
        where: { userId, status: 'ACTIVE' },
      }),
    ]);

    return {
      totalLinks,
      totalClicks,
      totalCampaigns,
      activeCampaigns,
    };
  }

  async getUserClicksByMarketplace(userId: string, days?: number) {
    const clicks = await this.prisma.affiliateLinkClick.groupBy({
      by: ['affiliateLinkId'],
      where: {
        affiliateLink: { userId },
        isBot: false,
        ...sinceDays(days),
      },
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
    });

    // Enrich with marketplace info
    const linkIds = clicks.map((c) => c.affiliateLinkId);
    const links = await this.prisma.affiliateLink.findMany({
      where: { id: { in: linkIds }, userId },
      select: { id: true, marketplace: true },
    });

    const linkMap = new Map(links.map((l) => [l.id, l.marketplace]));

    // Uma entrada por marketplace (soma dos cliques de todos os links do dono
    // naquele marketplace), da maior para a menor.
    const clicksPerMarketplace = new Map<string, number>();
    for (const c of clicks) {
      const marketplace = linkMap.get(c.affiliateLinkId);
      if (!marketplace) continue;
      clicksPerMarketplace.set(
        marketplace,
        (clicksPerMarketplace.get(marketplace) ?? 0) + c._count.id,
      );
    }

    return [...clicksPerMarketplace.entries()]
      .map(([marketplace, clickCount]) => ({ marketplace, clickCount }))
      .sort((a, b) => b.clickCount - a.clickCount);
  }

  // Cliques humanos por categoria do produto, só dos links do dono. Product/Category não têm
  // userId: o escopo vem dos links do usuário e links sem produto ficam de fora.
  async getUserClicksByCategory(userId: string) {
    const clicks = await this.prisma.affiliateLinkClick.groupBy({
      by: ['affiliateLinkId'],
      where: { affiliateLink: { userId }, isBot: false },
      _count: { id: true },
    });
    if (clicks.length === 0) return [];

    const links = await this.prisma.affiliateLink.findMany({
      where: { id: { in: clicks.map((c) => c.affiliateLinkId) }, userId },
      select: { id: true, product: { select: { category: { select: { id: true, name: true } } } } },
    });
    const linkToCategory = new Map(links.map((l) => [l.id, l.product?.category]));

    const totals = new Map<string, { category: string; clickCount: number }>();
    for (const c of clicks) {
      const category = linkToCategory.get(c.affiliateLinkId);
      if (!category) continue;
      const entry = totals.get(category.id) ?? { category: category.name, clickCount: 0 };
      entry.clickCount += c._count.id;
      totals.set(category.id, entry);
    }

    return [...totals.entries()]
      .map(([categoryId, { category, clickCount }]) => ({ categoryId, category, clickCount }))
      .sort((a, b) => b.clickCount - a.clickCount || a.category.localeCompare(b.category));
  }

  async getUserTopProducts(userId: string, limit = 10, days?: number) {
    const clicks = await this.prisma.affiliateLinkClick.groupBy({
      by: ['affiliateLinkId'],
      where: { affiliateLink: { userId }, isBot: false, ...sinceDays(days) },
      _count: { id: true },
    });
    if (clicks.length === 0) return [];

    const links = await this.prisma.affiliateLink.findMany({
      where: { id: { in: clicks.map((c) => c.affiliateLinkId) }, userId },
      select: { id: true, productId: true },
    });
    const linkToProduct = new Map(links.map((l) => [l.id, l.productId]));

    // Soma por produto antes de cortar no limite (links sem produto ficam de fora).
    const totals = new Map<string, number>();
    for (const c of clicks) {
      const productId = linkToProduct.get(c.affiliateLinkId);
      if (!productId) continue;
      totals.set(productId, (totals.get(productId) ?? 0) + c._count.id);
    }

    const top = [...totals.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, limit);
    if (top.length === 0) return [];

    // Product não tem userId: o escopo vem dos ids obtidos dos links do dono.
    const products = await this.prisma.product.findMany({
      where: { id: { in: top.map(([id]) => id) } },
      select: { id: true, name: true },
    });
    const names = new Map(products.map((p) => [p.id, p.name]));

    return top.flatMap(([productId, clickCount]) => {
      const name = names.get(productId);
      return name === undefined ? [] : [{ productId, name, clickCount }];
    });
  }

  // Cliques por cupom só dos links do próprio usuário. "Usos" = cliques; uso real no marketplace não é observável.
  async getUserCouponClicks(userId: string, limit = 10) {
    const links = await this.prisma.affiliateLink.findMany({
      where: { userId, couponId: { not: null } },
      select: { id: true, couponId: true },
    });
    const linkToCoupon = new Map(links.map((l) => [l.id, l.couponId]));

    const clicks = await this.prisma.affiliateLinkClick.groupBy({
      by: ['affiliateLinkId'],
      where: { affiliateLinkId: { in: [...linkToCoupon.keys()] }, isBot: false },
      _count: { id: true },
    });

    const byCoupon = new Map<string, number>();
    for (const c of clicks) {
      const couponId = linkToCoupon.get(c.affiliateLinkId);
      if (couponId) byCoupon.set(couponId, (byCoupon.get(couponId) ?? 0) + c._count.id);
    }

    return [...byCoupon.entries()]
      .map(([couponId, clickCount]) => ({ couponId, clickCount }))
      .sort((a, b) => b.clickCount - a.clickCount)
      .slice(0, limit);
  }

  async getFeedbackTrend(days = 30) {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const feedbacks = await this.prisma.feedback.groupBy({
      by: ['createdAt'],
      where: {
        createdAt: {
          gte: startDate,
        },
      },
      _count: {
        _all: true,
      },
      orderBy: {
        createdAt: 'asc',
      },
    });

    // Agrupar por dia
    const dailyStats: Record<string, number> = {};

    feedbacks.forEach((feedback) => {
      const date = feedback.createdAt.toISOString().split('T')[0];
      dailyStats[date] = (dailyStats[date] || 0) + feedback._count._all;
    });

    // Preencher dias sem feedbacks com 0
    const result = [];
    for (let i = 0; i < days; i++) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateString = date.toISOString().split('T')[0];
      result.unshift({
        date: dateString,
        count: dailyStats[dateString] || 0,
      });
    }

    return result;
  }

  async getUserAnalytics(userId: string) {
    const [user, feedbacks, likes, totalProducts] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
          profile: true,
        },
      }),
      this.prisma.feedback.findMany({
        where: { userId },
        include: {
          product: {
            include: {
              category: true,
            },
          },
          likes: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.feedbackLike.findMany({
        where: { userId },
        include: {
          feedback: {
            include: {
              product: true,
              // Autor do feedback curtido é um terceiro, não o dono destes
              // analytics — nunca o profile completo dele (telefone/bio/site).
              user: {
                select: { id: true, name: true },
              },
            },
          },
        },
      }),
      this.prisma.product.count(),
    ]);

    const averageRating =
      feedbacks.length > 0
        ? feedbacks.reduce((acc, curr) => acc + curr.rating, 0) / feedbacks.length
        : 0;

    const feedbackByProduct = await this.prisma.feedback.groupBy({
      by: ['productId'],
      where: { userId },
      _count: {
        _all: true,
      },
    });

    return {
      user,
      stats: {
        totalFeedbacks: feedbacks.length,
        totalLikes: likes.length,
        averageRating,
        productsReviewed: feedbackByProduct.length,
        totalProducts,
      },
      recentFeedbacks: feedbacks.slice(0, 5),
      recentLikes: likes.slice(0, 5).map((like) => like.feedback),
    };
  }

  async getAffiliateLinkAnalytics(userId: string) {
    const links = await this.prisma.affiliateLink.findMany({
      where: { userId },
      select: {
        id: true,
        marketplace: true,
        createdAt: true,
        product: { select: { id: true, name: true } },
        _count: { select: { clicks: { where: { isBot: false } } } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const ranked = links
      .map((link) => ({
        id: link.id,
        marketplace: link.marketplace,
        product: link.product,
        clicks: link._count.clicks,
        createdAt: link.createdAt,
      }))
      .sort((a, b) => b.clicks - a.clicks);

    return {
      totalLinks: links.length,
      totalClicks: ranked.reduce((sum, link) => sum + link.clicks, 0),
      links: ranked,
    };
  }

  // Única implementação de "lista de affiliateLinkId -> contagem de cliques",
  // usada tanto pelo overview quanto pelo detalhe de campanha, pra nunca
  // divergirem pro mesmo dado. `count` nunca duplica por repetição no `in`.
  private async countClicksForLinks(linkIds: string[]): Promise<number> {
    if (linkIds.length === 0) return 0;
    return this.prisma.affiliateLinkClick.count({
      where: { affiliateLinkId: { in: linkIds }, isBot: false },
    });
  }

  /** Cliques (sem robôs) por link, em uma única query para N links. */
  private async countClicksByLink(linkIds: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (linkIds.length === 0) return counts;
    const rows = await this.prisma.affiliateLinkClick.groupBy({
      by: ['affiliateLinkId'],
      where: { affiliateLinkId: { in: linkIds }, isBot: false },
      _count: { _all: true },
    });
    for (const row of rows) {
      counts.set(row.affiliateLinkId, row._count._all);
    }
    return counts;
  }

  async getCampaignsOverview(userId: string) {
    const campaigns = await this.prisma.campaign.findMany({
      where: { userId },
      select: { id: true, name: true, status: true },
      orderBy: { createdAt: 'desc' },
    });

    if (campaigns.length === 0) {
      return { campaigns: [] };
    }

    const campaignIds = campaigns.map((campaign) => campaign.id);

    // Agregações: nunca um findMany sem take devolvendo uma linha por post.
    // - linksByCampaign: combinações distintas de campaignId+affiliateLinkId
    //   (runOnce reaproveita o mesmo link pra vários posts do mesmo produto;
    //   aqui cada link só aparece uma vez por campanha, mesmo com N posts).
    // - statusCountsByCampaign: total de posts por campanha+status.
    const [linksByCampaign, statusCountsByCampaign] = await Promise.all([
      this.prisma.salesPost.groupBy({
        by: ['campaignId', 'affiliateLinkId'],
        where: { campaignId: { in: campaignIds } },
      }),
      this.prisma.salesPost.groupBy({
        by: ['campaignId', 'status'],
        where: { campaignId: { in: campaignIds } },
        _count: { _all: true },
      }),
    ]);

    const linkIdsByCampaign = new Map<string, string[]>();
    for (const row of linksByCampaign) {
      if (!row.affiliateLinkId) continue;
      const existing = linkIdsByCampaign.get(row.campaignId) ?? [];
      existing.push(row.affiliateLinkId);
      linkIdsByCampaign.set(row.campaignId, existing);
    }

    const publicationsByCampaign = new Map<string, number>();
    const failedPublicationsByCampaign = new Map<string, number>();
    for (const row of statusCountsByCampaign) {
      if (row.status === 'SENT') {
        publicationsByCampaign.set(row.campaignId, row._count._all);
      } else if (row.status === 'FAILED') {
        failedPublicationsByCampaign.set(row.campaignId, row._count._all);
      }
    }

    // Uma query para todas as campanhas (antes: um count por campanha, N+1).
    const allLinkIds = [...new Set([...linkIdsByCampaign.values()].flat())];
    const clicksByLink = await this.countClicksByLink(allLinkIds);

    const overviewCampaigns = campaigns.map((campaign) => {
      const linkIds = linkIdsByCampaign.get(campaign.id) ?? [];
      const clicks = linkIds.reduce((sum, id) => sum + (clicksByLink.get(id) ?? 0), 0);
      const publications = publicationsByCampaign.get(campaign.id) ?? 0;
      const failedPublications = failedPublicationsByCampaign.get(campaign.id) ?? 0;

      return {
        id: campaign.id,
        name: campaign.name,
        status: campaign.status,
        publications,
        failedPublications,
        clicks,
        ctr: publications > 0 ? Number((clicks / publications).toFixed(2)) : null,
      };
    });

    return { campaigns: overviewCampaigns };
  }

  async getCampaignAnalytics(userId: string, campaignId: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, userId },
      select: { id: true, name: true },
    });
    if (!campaign) {
      throw new NotFoundException('Campanha não encontrada');
    }

    const [statusCounts, linkGroups] = await Promise.all([
      this.prisma.salesPost.groupBy({
        by: ['status'],
        where: { campaignId },
        _count: { _all: true },
      }),
      this.prisma.salesPost.groupBy({
        by: ['affiliateLinkId'],
        where: { campaignId },
      }),
    ]);

    const publications = statusCounts.find((row) => row.status === 'SENT')?._count._all ?? 0;
    const failedPublications =
      statusCounts.find((row) => row.status === 'FAILED')?._count._all ?? 0;

    const linkIds = linkGroups
      .map((row) => row.affiliateLinkId)
      .filter((linkId): linkId is string => linkId !== null);

    const clicks = await this.countClicksForLinks(linkIds);

    return {
      campaign,
      publications,
      failedPublications,
      clicks,
      ctr: publications > 0 ? Number((clicks / publications).toFixed(2)) : null,
      // Conversões/receita estimada não são exibidas: exigiriam um retorno
      // confiável do marketplace (postback ou API de vendas), que ainda
      // não existe — melhor omitir do que fabricar um número.
      conversions: null,
      estimatedRevenue: null,
    };
  }
}
