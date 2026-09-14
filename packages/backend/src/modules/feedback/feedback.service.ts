import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateFeedbackDto } from './dto/create-feedback.dto';
import { UpdateFeedbackDto } from './dto/update-feedback.dto';

// Nunca inclui o hash de senha na resposta — só os campos públicos do autor.
const SAFE_USER_SELECT = {
  id: true,
  name: true,
  role: true,
  profile: true,
} as const;

@Injectable()
export class FeedbackService {
  constructor(private prisma: PrismaService) {}

  async create(userId: string, createFeedbackDto: CreateFeedbackDto) {
    const product = await this.prisma.product.findUnique({
      where: { id: createFeedbackDto.productId },
      select: { id: true },
    });

    if (!product) {
      throw new NotFoundException('Produto não encontrado');
    }

    const existingFeedback = await this.prisma.feedback.findFirst({
      where: {
        userId,
        productId: createFeedbackDto.productId,
      },
      select: { id: true },
    });

    if (existingFeedback) {
      throw new ForbiddenException('Você já deu feedback para este produto');
    }

    return this.prisma.feedback.create({
      data: {
        rating: createFeedbackDto.rating,
        comment: createFeedbackDto.comment,
        productId: createFeedbackDto.productId,
        userId,
      },
      include: {
        user: { select: SAFE_USER_SELECT },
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

    const where: { productId?: string; userId?: string } = {};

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
          user: { select: SAFE_USER_SELECT },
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
        user: { select: SAFE_USER_SELECT },
        product: true,
        likes: {
          include: {
            user: { select: SAFE_USER_SELECT },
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
    const feedback = await this.prisma.feedback.findUnique({
      where: { id },
      select: { userId: true },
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
        user: { select: SAFE_USER_SELECT },
        product: true,
        likes: true,
      },
    });
  }

  async remove(id: string, userId: string) {
    const feedback = await this.prisma.feedback.findUnique({
      where: { id },
      select: { userId: true },
    });

    if (!feedback) {
      throw new NotFoundException('Feedback não encontrado');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (feedback.userId !== userId && user?.role !== 'ADMIN') {
      throw new ForbiddenException('Você não pode remover este feedback');
    }

    return this.prisma.feedback.delete({
      where: { id },
    });
  }

  async likeFeedback(feedbackId: string, userId: string) {
    const feedback = await this.prisma.feedback.findUnique({
      where: { id: feedbackId },
      select: { id: true },
    });

    if (!feedback) {
      throw new NotFoundException('Feedback não encontrado');
    }

    const existingLike = await this.prisma.feedbackLike.findUnique({
      where: {
        userId_feedbackId: {
          userId,
          feedbackId,
        },
      },
    });

    if (existingLike) {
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
        user: { select: SAFE_USER_SELECT },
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
