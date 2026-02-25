import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateFeedbackDto } from './dto/create-feedback.dto';
import { UpdateFeedbackDto } from './dto/update-feedback.dto';

@Injectable()
export class FeedbackService {
  constructor(private prisma: PrismaService) {}

  async create(userId: string, createFeedbackDto: CreateFeedbackDto) {
    // Verificar se o produto existe
    const product = await this.prisma.product.findUnique({
      where: { id: createFeedbackDto.productId },
    });

    if (!product) {
      throw new NotFoundException('Produto não encontrado');
    }

    // Verificar se o usuário já deu feedback para este produto
    const existingFeedback = await this.prisma.feedback.findFirst({
      where: {
        userId,
        productId: createFeedbackDto.productId,
      },
    });

    if (existingFeedback) {
      throw new ForbiddenException('Você já deu feedback para este produto');
    }

    return this.prisma.feedback.create({
      data: {
        ...createFeedbackDto,
        userId,
      } as any,
      include: {
        user: {
          include: { profile: true },
        },
        product: true,
        likes: true,
        _count: {
          select: { likes: true },
        },
      },
    });
  }

  async findAll(page = 1, limit = 10, productId?: string, userId?: string) {
    const skip = (page - 1) * limit;

    const where: any = {};

    if (productId) {
      where.productId = productId;
    }

    if (userId) {
      where.userId = userId;
    }

    const [feedbacks, total] = await Promise.all([
      this.prisma.feedback.findMany({
        where,
        skip,
        take: limit,
        include: {
          user: {
            include: { profile: true },
          },
          product: true,
          likes: true,
          _count: {
            select: { likes: true },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      }),
      this.prisma.feedback.count({ where }),
    ]);

    return {
      feedbacks,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    const feedback = await this.prisma.feedback.findUnique({
      where: { id },
      include: {
        user: {
          include: { profile: true },
        },
        product: true,
        likes: {
          include: {
            user: {
              include: { profile: true },
            },
          },
        },
        _count: {
          select: { likes: true },
        },
      },
    });

    if (!feedback) {
      throw new NotFoundException('Feedback não encontrado');
    }

    return feedback;
  }

  async update(
    id: string,
    userId: string,
    updateFeedbackDto: UpdateFeedbackDto,
  ) {
    // Verificar se o feedback existe e pertence ao usuário
    const feedback = await this.prisma.feedback.findUnique({
      where: { id },
    });

    if (!feedback) {
      throw new NotFoundException('Feedback não encontrado');
    }

    if (feedback.userId !== userId) {
      throw new ForbiddenException('Você não pode editar este feedback');
    }

    return this.prisma.feedback.update({
      where: { id },
      data: updateFeedbackDto,
      include: {
        user: {
          include: { profile: true },
        },
        product: true,
        likes: true,
      },
    });
  }

  async remove(id: string, userId: string) {
    // Verificar se o feedback existe e pertence ao usuário
    const feedback = await this.prisma.feedback.findUnique({
      where: { id },
    });

    if (!feedback) {
      throw new NotFoundException('Feedback não encontrado');
    }

    // Permitir que admin também delete
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (feedback.userId !== userId && user.role !== 'ADMIN') {
      throw new ForbiddenException('Você não pode remover este feedback');
    }

    return this.prisma.feedback.delete({
      where: { id },
    });
  }

  async likeFeedback(feedbackId: string, userId: string) {
    // Verificar se o feedback existe
    const feedback = await this.prisma.feedback.findUnique({
      where: { id: feedbackId },
    });

    if (!feedback) {
      throw new NotFoundException('Feedback não encontrado');
    }

    // Verificar se já curtiu
    const existingLike = await this.prisma.feedbackLike.findUnique({
      where: {
        userId_feedbackId: {
          userId,
          feedbackId,
        },
      },
    });

    if (existingLike) {
      // Remover like
      await this.prisma.feedbackLike.delete({
        where: {
          userId_feedbackId: {
            userId,
            feedbackId,
          },
        },
      });
      return { liked: false };
    } else {
      // Adicionar like
      await this.prisma.feedbackLike.create({
        data: {
          userId,
          feedbackId,
        },
      });
      return { liked: true };
    }
  }

  async getStats() {
    const totalFeedbacks = await this.prisma.feedback.count();
    const totalLikes = await this.prisma.feedbackLike.count();
    const averageRating = await this.prisma.feedback.aggregate({
      _avg: {
        rating: true,
      },
    });

    const recentFeedbacks = await this.prisma.feedback.findMany({
      take: 10,
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        user: {
          include: { profile: true },
        },
        product: true,
        _count: {
          select: { likes: true },
        },
      },
    });

    return {
      totalFeedbacks,
      totalLikes,
      averageRating: averageRating._avg.rating || 0,
      recentFeedbacks,
    };
  }
}
