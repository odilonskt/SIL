import { createHash } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisService } from '../shared/redis/redis.service';
import { CreateProductDto, UpdateProductDto } from './dto/create-product.dto';

// Teto de sugestões por usuário em 24 h (#81): sem ele qualquer conta autenticada enche a fila de moderação.
// Janela móvel (não o dia do calendário), então não depende de fuso. É um freio anti-abuso, não uma regra de
// plano: a contagem e o `create` não são atômicos, e uma rajada paralela pode passar do teto por poucas unidades.
export const MAX_SUGGESTIONS_PER_DAY = 10;
const SUGGESTION_WINDOW_MS = 24 * 60 * 60 * 1000;

// Só os campos do autor de um feedback que a UI realmente usa (nome +
// avatar) — nunca o hash de senha, e nunca o resto do UserProfile
// (telefone, bio, site). GET /products/:id é @Public() (sem login), então
// qualquer over-fetch aqui vaza dado pessoal pra qualquer um na internet,
// não só pra usuários autenticados.
const SAFE_USER_SELECT = {
  id: true,
  name: true,
  profile: { select: { imageUrl: true } },
} as const;

// Campos do detalhe de produto expostos pela API pública por chave: dados do
// catálogo + contadores. Sem feedbacks (e portanto sem autores) e sem
// suggestedByUserId.
const PUBLIC_PRODUCT_SUMMARY_SELECT = {
  id: true,
  name: true,
  description: true,
  price: true,
  originalPrice: true,
  imageUrl: true,
  createdAt: true,
  category: { select: { id: true, name: true } },
  _count: { select: { feedbacks: true, views: true } },
} as const;

// Produto nas rotas públicas (GET /products, /products/:id, /products/stats): lista explícita de campos, e não
// o produto inteiro, que traria suggestedByUserId (id interno de quem sugeriu). Allowlist em vez de omit: campo
// novo no modelo não sai por padrão. Os campos são os que o frontend consome (components/products/types.ts).
const PUBLIC_PRODUCT_SELECT = {
  id: true,
  name: true,
  description: true,
  categoryId: true,
  status: true,
  price: true,
  originalPrice: true,
  imageUrl: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, name: true } },
  _count: { select: { feedbacks: true, views: true } },
} as const;

const VIEW_DEDUPE_SECONDS = 30 * 60;

/**
 * BR-MKT-012: preço original abaixo do preço atual geraria um "de/por" falso nos textos (BR-CONT-001). Só confere
 * quando os dois vêm na mesma requisição; no PATCH com um só campo o outro valor está no banco.
 */
/** Gravar um preço novo é conferi-lo agora (#479): a campanha só publica preço recente. */
function priceChecked(dto: { price?: number }): { priceCheckedAt?: Date } {
  return dto.price !== undefined ? { priceCheckedAt: new Date() } : {};
}

function assertOriginalPriceNotBelowPrice(dto: { price?: number; originalPrice?: number }): void {
  if (dto.price !== undefined && dto.originalPrice !== undefined && dto.originalPrice < dto.price) {
    throw new BadRequestException('O preço original não pode ser menor que o preço atual');
  }
}

@Injectable()
export class ProductsService {
  constructor(
    private prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly redis: RedisService,
  ) {}

  async create(userId: string, createProductDto: CreateProductDto) {
    await this.assertAdmin(userId, 'criar produtos');
    assertOriginalPriceNotBelowPrice(createProductDto);

    return this.prisma.product.create({
      data: {
        ...createProductDto,
        ...priceChecked(createProductDto),
        // Cadastro direto por admin já entra aprovado (RN04); o fluxo de
        // sugestão por usuário comum (suggest(), ex.: via bot do Telegram)
        // entra como PENDING — ver suggestedByUserId.
        status: 'APPROVED',
      },
      include: {
        category: true,
        feedbacks: {
          include: {
            user: { select: SAFE_USER_SELECT },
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

  /**
   * Um usuário comum sugere um produto novo pro catálogo (ex.: via
   * "/montarproduto" no bot do Telegram) — sempre PENDING, nunca
   * auto-aprovado, até um admin revisar (RN04 continua valendo). Diferente
   * de `create()`, que é ação de admin e já entra aprovada.
   */
  async suggest(userId: string, createProductDto: CreateProductDto) {
    assertOriginalPriceNotBelowPrice(createProductDto);
    const recentSuggestions = await this.prisma.product.count({
      where: {
        suggestedByUserId: userId,
        createdAt: { gte: new Date(Date.now() - SUGGESTION_WINDOW_MS) },
      },
    });
    if (recentSuggestions >= MAX_SUGGESTIONS_PER_DAY) {
      throw new HttpException(
        'Limite diário de sugestões de produto atingido. Tente novamente mais tarde.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const product = await this.prisma.product.create({
      data: {
        ...createProductDto,
        status: 'PENDING',
        suggestedByUserId: userId,
      },
      include: { category: true },
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'PRODUCT_SUGGESTED',
        entity: 'Product',
        entityId: product.id,
        userId,
      },
    });

    return product;
  }

  async findAll(page = 1, limit = 10, categoryId?: string, search?: string) {
    const skip = (page - 1) * limit;

    const where: Prisma.ProductWhereInput = { status: 'APPROVED' };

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
        select: PUBLIC_PRODUCT_SELECT,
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
    const product = await this.prisma.product.findUnique({
      where: { id },
      select: {
        ...PUBLIC_PRODUCT_SELECT,
        feedbacks: {
          // Sem `likes`: a lista de curtidas traria o userId de cada pessoa. `_count.likes` basta.
          include: {
            user: { select: SAFE_USER_SELECT },
            _count: {
              select: { likes: true },
            },
          },
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    if (!product || product.status !== 'APPROVED') {
      throw new NotFoundException('Produto não encontrado');
    }

    // Só depois de validar o produto: id inventado ou não aprovado não grava nada.
    if (ip || userAgent) {
      // Sem IP não há chave de dedupe confiável (um hash fixo colapsaria todos): grava normalmente.
      const firstView = ip
        ? await this.redis.claimOnce(
            `dedupe:product-view:${id}:${createHash('sha256').update(ip).digest('hex')}`,
            VIEW_DEDUPE_SECONDS,
          )
        : true;
      if (firstView) {
        await this.prisma.productViewLog.create({ data: { productId: id, ip, userAgent } });
      }
    }

    return product;
  }

  // Detalhe enxuto para a API pública por chave (public-api/products/:id).
  // Diferente de findOne: nunca grava ProductViewLog (leitura de integração
  // não é visualização de pessoa) e não devolve a lista de feedbacks, só os
  // contadores. Filtra APPROVED no where, então pendente/rejeitado/arquivado
  // responde 404 igual a inexistente (não dá pra enumerar o que não é público).
  async findApprovedSummary(id: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, status: 'APPROVED' },
      select: PUBLIC_PRODUCT_SUMMARY_SELECT,
    });

    if (!product) {
      throw new NotFoundException('Produto não encontrado');
    }

    return product;
  }

  async update(id: string, userId: string, updateProductDto: UpdateProductDto) {
    await this.assertAdmin(userId, 'atualizar produtos');
    assertOriginalPriceNotBelowPrice(updateProductDto);

    return this.prisma.product.update({
      where: { id },
      data: { ...updateProductDto, ...priceChecked(updateProductDto) },
      include: {
        category: true,
        feedbacks: {
          include: {
            user: { select: SAFE_USER_SELECT },
          },
        },
      },
    });
  }

  async remove(id: string, userId: string) {
    await this.assertAdmin(userId, 'remover produtos');

    await this.assertExists(id);

    // Feedback e campanha nunca somem em silêncio: com dependência, 409 apontando o `archive`.
    // Os logs de visualização são só telemetria (todo GET público grava um), então saem junto.
    // Dependente criado entre a contagem e a exclusão: a FK (RESTRICT) lança P2003, que o filtro global
    // de exceções (shared/filters) já converte em 409; não há segundo mapeamento aqui.
    return this.prisma.$transaction(async (tx) => {
      const [feedbacks, campaigns] = await Promise.all([
        tx.feedback.count({ where: { productId: id } }),
        tx.campaignProduct.count({ where: { productId: id } }),
      ]);
      if (feedbacks > 0 || campaigns > 0) {
        throw new ConflictException(
          'Produto com feedbacks ou campanhas não pode ser excluído; arquive-o.',
        );
      }
      await tx.productViewLog.deleteMany({ where: { productId: id } });
      return tx.product.delete({ where: { id } });
    });
  }

  async approve(id: string) {
    const product = await this.assertExists(id);
    const updated = await this.prisma.product.update({
      where: { id },
      data: { status: 'APPROVED' },
    });

    if (product.suggestedByUserId) {
      await this.notifications.create(product.suggestedByUserId, {
        type: 'PRODUCT_APPROVED',
        title: 'Produto aprovado',
        message: `Seu produto "${product.name}" foi aprovado e já pode ser divulgado.`,
      });
    }

    return updated;
  }

  async reject(id: string) {
    const product = await this.assertExists(id);
    const updated = await this.prisma.product.update({
      where: { id },
      data: { status: 'REJECTED' },
    });

    if (product.suggestedByUserId) {
      await this.notifications.create(product.suggestedByUserId, {
        type: 'PRODUCT_REJECTED',
        title: 'Produto não aprovado',
        message: `Seu produto "${product.name}" não foi aprovado para divulgação.`,
      });
    }

    return updated;
  }

  async archive(id: string) {
    await this.assertExists(id);
    return this.prisma.product.update({
      where: { id },
      data: { status: 'ARCHIVED' },
    });
  }

  async getStats() {
    const approvedWhere = { status: 'APPROVED' as const };

    const totalProducts = await this.prisma.product.count({
      where: approvedWhere,
    });
    const totalViews = await this.prisma.productViewLog.count();
    const totalFeedbacks = await this.prisma.feedback.count();

    const topProducts = await this.prisma.product.findMany({
      where: approvedWhere,
      take: 5,
      orderBy: {
        feedbacks: {
          _count: 'desc',
        },
      },
      select: PUBLIC_PRODUCT_SELECT,
    });

    return {
      totalProducts,
      totalViews,
      totalFeedbacks,
      topProducts,
    };
  }

  async findRandomApproved(categoryId: string | undefined, userId: string) {
    const where = {
      status: 'APPROVED' as const,
      ...(categoryId ? { categoryId } : {}),
    };

    const total = await this.prisma.product.count({ where });
    if (total === 0) {
      throw new NotFoundException('Nenhum produto aprovado encontrado para os filtros informados');
    }

    const skip = Math.floor(Math.random() * total);
    const [product] = await this.prisma.product.findMany({
      where,
      skip,
      take: 1,
      select: {
        id: true,
        name: true,
        description: true,
        createdAt: true,
        category: { select: { name: true } },
        affiliateLinks: {
          // Só o link do dono da chave: sem o filtro, `take: 1` devolveria o do primeiro usuário que calhar.
          where: { userId },
          select: { generatedUrl: true, marketplace: true },
          take: 1,
        },
      },
    });

    return product;
  }

  private async assertAdmin(userId: string, action: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!user || user.role !== 'ADMIN') {
      throw new ForbiddenException(`Apenas administradores podem ${action}`);
    }
  }

  private async assertExists(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      select: { id: true, name: true, suggestedByUserId: true },
    });

    if (!product) {
      throw new NotFoundException('Produto não encontrado');
    }

    return product;
  }
}
