import { Injectable } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';

@Injectable()
export class AnalyticsService {
  constructor(private prisma: PrismaService) {}

  async getDashboardStats() {
    const [
      totalUsers,
      totalProducts,
      totalFeedbacks,
      totalCategories,
      recentUsers,
      recentProducts,
      topProducts,
      feedbackByDate,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.product.count(),
      this.prisma.feedback.count(),
      this.prisma.category.count(),
      this.prisma.user.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        include: { profile: true },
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
        products: totalProducts,
        feedbacks: totalFeedbacks,
        categories: totalCategories,
      },
      recent: {
        users: recentUsers.map((user) => {
          const { password, ...userWithoutPassword } = user;
          return userWithoutPassword;
        }),
        products: recentProducts,
      },
      topProducts,
      feedbackTrend: feedbackByDate,
    };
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
        include: { profile: true },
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
              user: {
                include: { profile: true },
              },
            },
          },
        },
      }),
      this.prisma.product.count(),
    ]);

    const averageRating =
      feedbacks.length > 0
        ? feedbacks.reduce((acc, curr) => acc + curr.rating, 0) /
          feedbacks.length
        : 0;

    const feedbackByProduct = await this.prisma.feedback.groupBy({
      by: ['productId'],
      where: { userId },
      _count: {
        _all: true,
      },
    });

    return {
      user: {
        ...user,
        password: undefined,
      },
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
}
