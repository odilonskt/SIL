import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';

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

  async getUserStats(userId: string) {
    const [totalLinks, totalClicks, totalCampaigns, activeCampaigns] = await Promise.all([
      this.prisma.affiliateLink.count({
        where: { userId },
      }),
      this.prisma.affiliateLinkClick.count({
        where: {
          affiliateLink: { userId },
          isBot: false,
        },
      }),
      this.prisma.campaign.count({
        where: { userId },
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

  async getUserClicksByMarketplace(userId: string) {
    const clicks = await this.prisma.affiliateLinkClick.groupBy({
      by: ['affiliateLinkId'],
      where: {
        affiliateLink: { userId },
        isBot: false,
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

  async getUserTopProducts(userId: string, limit = 10) {
    const clicks = await this.prisma.affiliateLinkClick.groupBy({
      by: ['affiliateLinkId'],
      where: { affiliateLink: { userId }, isBot: false },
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
    const posts = await this.prisma.salesPost.findMany({
      where: { campaignId: { in: campaignIds } },
      select: { campaignId: true, status: true, affiliateLinkId: true },
    });

    const linkIds = [
      ...new Set(
        posts
          .map((post) => post.affiliateLinkId)
          .filter((linkId): linkId is string => linkId !== null),
      ),
    ];

    const clicksByLink = linkIds.length
      ? await this.prisma.affiliateLinkClick.groupBy({
          by: ['affiliateLinkId'],
          where: { affiliateLinkId: { in: linkIds }, isBot: false },
          _count: { _all: true },
        })
      : [];
    const clicksByLinkId = new Map(
      clicksByLink.map((entry) => [entry.affiliateLinkId, entry._count._all]),
    );

    return {
      campaigns: campaigns.map((campaign) => {
        const campaignPosts = posts.filter((post) => post.campaignId === campaign.id);
        const publications = campaignPosts.filter((post) => post.status === 'SENT').length;
        const failedPublications = campaignPosts.filter((post) => post.status === 'FAILED').length;
        const clicks = campaignPosts.reduce((sum, post) => {
          if (!post.affiliateLinkId) return sum;
          return sum + (clicksByLinkId.get(post.affiliateLinkId) ?? 0);
        }, 0);

        return {
          id: campaign.id,
          name: campaign.name,
          status: campaign.status,
          publications,
          failedPublications,
          clicks,
          ctr: publications > 0 ? Number((clicks / publications).toFixed(2)) : null,
        };
      }),
    };
  }

  async getCampaignAnalytics(userId: string, campaignId: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, userId },
      select: { id: true, name: true },
    });
    if (!campaign) {
      throw new NotFoundException('Campanha não encontrada');
    }

    const posts = await this.prisma.salesPost.findMany({
      where: { campaignId },
      select: { status: true, affiliateLinkId: true },
    });

    const publications = posts.filter((post) => post.status === 'SENT').length;
    const failedPublications = posts.filter((post) => post.status === 'FAILED').length;

    const linkIds = posts
      .map((post) => post.affiliateLinkId)
      .filter((linkId): linkId is string => linkId !== null);

    const clicks = linkIds.length
      ? await this.prisma.affiliateLinkClick.count({
          where: { affiliateLinkId: { in: linkIds }, isBot: false },
        })
      : 0;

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
