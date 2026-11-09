import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateFeedbackDto } from './dto/create-feedback.dto';
import { UpdateFeedbackDto } from './dto/update-feedback.dto';

// Só os campos do autor que a UI realmente usa (nome + avatar) — nunca o
// hash de senha, e nunca o resto do UserProfile (telefone, bio, site), que
// vazaria dados pessoais de qualquer autor pra qualquer usuário autenticado
// que veja o feedback.
const SAFE_USER_SELECT = {
  id: true,
  name: true,
  profile: { select: { imageUrl: true } },
} as const;

// Produto de um feedback: só o que a UI usa (feedback.product.name). O produto inteiro traria
// suggestedByUserId e, num produto ainda não aprovado, dados que não são públicos.
const FEEDBACK_PRODUCT_SELECT = { id: true, name: true } as const;

// Feedback de produto que não está APPROVED (PENDING, REJECTED, ARCHIVED) é tratado como inexistente
// nas leituras e no like: o id de um feedback não revela a existência de um produto em moderação.
const APPROVED_PRODUCT = { status: 'APPROVED' } as const;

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
        product: { select: FEEDBACK_PRODUCT_SELECT },
        _count: {
          select: { likes: true },
        },
      },
    });
  }

  async findAll(viewerId: string, page = 1, limit = 10, productId?: string, authorId?: string) {
    const skip = (page - 1) * limit;

    const where: { productId?: string; userId?: string; product: typeof APPROVED_PRODUCT } = {
      product: APPROVED_PRODUCT,
    };

    if (productId) {
      where.productId = productId;
    }

    if (authorId) {
      where.userId = authorId;
    }

    const [feedbacks, total] = await Promise.all([
      this.prisma.feedback.findMany({
        where,
        skip,
        take: limit,
        include: {
          user: { select: SAFE_USER_SELECT },
          product: { select: FEEDBACK_PRODUCT_SELECT },
          // Só a própria curtida do usuário logado (0 ou 1 linha), não a
          // lista inteira — o total já vem de _count, buscar todo mundo que
          // curtiu só pra saber "eu curti?" seria um over-fetch e tanto.
          likes: { where: { userId: viewerId }, select: { id: true } },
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
      feedbacks: feedbacks.map(({ likes, ...feedback }) => ({
        ...feedback,
        likedByMe: likes.length > 0,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async toggleLike(userId: string, feedbackId: string) {
    const feedback = await this.prisma.feedback.findUnique({
      where: { id: feedbackId, product: APPROVED_PRODUCT },
      select: { id: true },
    });
    if (!feedback) {
      throw new NotFoundException('Feedback não encontrado');
    }

    const existing = await this.prisma.feedbackLike.findUnique({
      where: { userId_feedbackId: { userId, feedbackId } },
      select: { id: true },
    });

    if (existing) {
      await this.prisma.feedbackLike.delete({ where: { id: existing.id } });
    } else {
      await this.prisma.feedbackLike.create({ data: { userId, feedbackId } });
    }

    const likesCount = await this.prisma.feedbackLike.count({ where: { feedbackId } });
    return { liked: !existing, likesCount };
  }

  async findOne(id: string) {
    const feedback = await this.prisma.feedback.findUnique({
      where: { id, product: APPROVED_PRODUCT },
      include: {
        user: { select: SAFE_USER_SELECT },
        product: { select: FEEDBACK_PRODUCT_SELECT },
        // Sem a lista de quem curtiu (userId e perfil de cada pessoa): só a contagem.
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

  async update(id: string, userId: string, updateFeedbackDto: UpdateFeedbackDto) {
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
        product: { select: FEEDBACK_PRODUCT_SELECT },
        _count: {
          select: { likes: true },
        },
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

  async getStats() {
    const totalFeedbacks = await this.prisma.feedback.count();
    const totalLikes = await this.prisma.feedbackLike.count();
    const averageRating = await this.prisma.feedback.aggregate({
      _avg: {
        rating: true,
      },
    });

    const recentFeedbacks = await this.prisma.feedback.findMany({
      where: { product: APPROVED_PRODUCT },
      take: 10,
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        user: { select: SAFE_USER_SELECT },
        product: { select: FEEDBACK_PRODUCT_SELECT },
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
