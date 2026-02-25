import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateProductDto, UpdateProductDto } from './dto/create-product.dto';

@Injectable()
export class ProductsService {
  constructor(private prisma: PrismaService) {}

  async create(userId: string, createProductDto: CreateProductDto) {
    // Verificar se o usuário é admin
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'Apenas administradores podem criar produtos',
      );
    }

    return this.prisma.product.create({
      data: {
        ...createProductDto,
      },
      include: {
        category: true,
        feedbacks: {
          include: {
            user: {
              include: { profile: true },
            },
          },
        },
        _count: {
          select: {
            feedbacks: true,
            views: true,
          },
        },
      },
    });
  }

  async findAll(page = 1, limit = 10, categoryId?: string, search?: string) {
    const skip = (page - 1) * limit;

    const where: any = {};

    if (categoryId) {
      where.categoryId = categoryId;
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [products, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        skip,
        take: limit,
        include: {
          category: true,
          _count: {
            select: {
              feedbacks: true,
              views: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      products,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string, ip?: string, userAgent?: string) {
    // Registrar visualização
    if (ip || userAgent) {
      await this.prisma.productViewLog.create({
        data: {
          productId: id,
          ip,
          userAgent,
        },
      });
    }

    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        category: true,
        feedbacks: {
          include: {
            user: {
              include: { profile: true },
            },
            likes: true,
            _count: {
              select: { likes: true },
            },
          },
          orderBy: {
            createdAt: 'desc',
          },
        },
        _count: {
          select: {
            feedbacks: true,
            views: true,
          },
        },
      },
    });

    if (!product) {
      throw new NotFoundException('Produto não encontrado');
    }

    return product;
  }

  async update(id: string, userId: string, updateProductDto: UpdateProductDto) {
    // Verificar se o usuário é admin
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'Apenas administradores podem atualizar produtos',
      );
    }

    return this.prisma.product.update({
      where: { id },
      data: updateProductDto,
      include: {
        category: true,
        feedbacks: {
          include: {
            user: {
              include: { profile: true },
            },
          },
        },
      },
    });
  }

  async remove(id: string, userId: string) {
    // Verificar se o usuário é admin
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'Apenas administradores podem remover produtos',
      );
    }

    return this.prisma.product.delete({
      where: { id },
    });
  }

  async getStats() {
    const totalProducts = await this.prisma.product.count();
    const totalViews = await this.prisma.productViewLog.count();
    const totalFeedbacks = await this.prisma.feedback.count();

    const topProducts = await this.prisma.product.findMany({
      take: 5,
      orderBy: {
        feedbacks: {
          _count: 'desc',
        },
      },
      include: {
        _count: {
          select: {
            feedbacks: true,
            views: true,
          },
        },
        category: true,
      },
    });

    return {
      totalProducts,
      totalViews,
      totalFeedbacks,
      topProducts,
    };
  }
}
