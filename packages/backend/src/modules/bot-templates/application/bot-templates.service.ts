import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { MAX_LIST_ITEMS } from '../../shared/pagination/max-list-items';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { looserOverrides, visibleBotsWhere } from '../domain/bot-template-policy';
import {
  ActivateBotTemplateDto,
  CreateBotTemplateDto,
  ListBotTemplatesQueryDto,
  UpdateBotTemplateDto,
} from '../dto/bot-template.dto';

/** Teto de produtos copiados para a campanha do bot (design D3). */
export const MAX_BOT_PRODUCTS = 200;

/** O que o cliente vê de um bot: sem dono nem autor. */
const CLIENT_SELECT = {
  id: true,
  name: true,
  description: true,
  body: true,
  categoryIds: true,
  platforms: true,
  minTier: true,
  intervalMinutes: true,
  approvalMode: true,
  minPrice: true,
  maxPrice: true,
  minDiscountPercent: true,
  minRating: true,
  repeatCooldownHours: true,
} as const;

const ADMIN_SELECT = {
  ...CLIENT_SELECT,
  ownerUserId: true,
  // Só id e nome do dono: nunca e-mail nem outros campos do usuário.
  owner: { select: { id: true, name: true } },
  isActive: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class BotTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
  ) {}

  usage(userId: string) {
    return this.planAccess.getBotUsage(userId);
  }

  async listVisible(userId: string) {
    const tier = await this.planAccess.getPlanTier(userId);
    return this.prisma.botTemplate.findMany({
      where: visibleBotsWhere(userId, tier),
      select: CLIENT_SELECT,
      orderBy: { createdAt: 'desc' },
      take: MAX_LIST_ITEMS,
    });
  }

  /** Fora do filtro de visibilidade (alheio, inativo, tier acima) é 404, nunca 403 (D2). */
  async findVisible(userId: string, id: string) {
    const tier = await this.planAccess.getPlanTier(userId);
    const bot = await this.prisma.botTemplate.findFirst({
      where: { id, ...visibleBotsWhere(userId, tier) },
      select: CLIENT_SELECT,
    });
    if (!bot) {
      throw new NotFoundException('Bot não encontrado');
    }
    return bot;
  }

  /**
   * Ativação (design D3): cria um ContentTemplate e uma Campaign DRAFT com os produtos APPROVED das categorias do
   * bot, tudo numa transação. O cliente liga a campanha pelo fluxo normal (`PATCH /campaigns/:id/activate`).
   */
  async activate(userId: string, id: string, dto: ActivateBotTemplateDto) {
    const tier = await this.planAccess.getPlanTier(userId);
    if (!tier) {
      throw new ForbiddenException('Assinatura ativa necessária para ativar bots prontos');
    }
    const bot = await this.prisma.botTemplate.findFirst({
      where: { id, ...visibleBotsWhere(userId, tier) },
    });
    if (!bot) {
      throw new NotFoundException('Bot não encontrado');
    }
    const { connectionId, ...overrides } = dto;
    const loose = looserOverrides(bot, overrides);
    if (loose.length > 0) {
      throw new BadRequestException(
        `Os filtros só podem ser mais restritos que os do bot: ${loose.join(', ')}`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await this.planAccess.assertCanActivateBot(userId, tx);

      const connection = await tx.socialConnection.findFirst({
        where: { id: connectionId, userId },
        select: { id: true, platform: true },
      });
      if (!connection) {
        throw new NotFoundException('Conexão não encontrada');
      }
      await this.planAccess.assertCanUsePlatform(userId, connection.platform);
      if (!bot.platforms.includes(connection.platform)) {
        throw new ForbiddenException(`Este bot não publica em ${connection.platform}`);
      }

      const products = await tx.product.findMany({
        where: { status: 'APPROVED', categoryId: { in: bot.categoryIds } },
        orderBy: { createdAt: 'desc' },
        take: MAX_BOT_PRODUCTS,
        select: { id: true },
      });
      // 422: o pedido é válido, mas hoje não há o que divulgar; nada é criado.
      if (products.length === 0) {
        throw new UnprocessableEntityException(
          'Ainda não há produtos aprovados nas categorias deste bot',
        );
      }

      // Texto do bot não conta em maxContentTemplates (D4): o teto é maxActiveBots.
      const template = await tx.contentTemplate.create({
        data: { userId, name: bot.name, body: bot.body },
        select: { id: true },
      });
      return tx.campaign.create({
        data: {
          userId,
          name: bot.name,
          botTemplateId: bot.id,
          templateId: template.id,
          connectionId: connection.id,
          approvalMode: bot.approvalMode,
          intervalMinutes: overrides.intervalMinutes ?? bot.intervalMinutes,
          minPrice: overrides.minPrice ?? bot.minPrice,
          maxPrice: overrides.maxPrice ?? bot.maxPrice,
          minDiscountPercent: overrides.minDiscountPercent ?? bot.minDiscountPercent,
          minRating: overrides.minRating ?? bot.minRating,
          repeatCooldownHours: bot.repeatCooldownHours,
          products: { create: products.map((product) => ({ productId: product.id })) },
        },
        select: {
          id: true,
          name: true,
          status: true,
          botTemplateId: true,
          templateId: true,
          connectionId: true,
          intervalMinutes: true,
          approvalMode: true,
          _count: { select: { products: true } },
        },
      });
    });
  }

  listAll(filters: ListBotTemplatesQueryDto = {}) {
    const { kind, isActive, minTier } = filters;
    return this.prisma.botTemplate.findMany({
      where: {
        ...(kind && { ownerUserId: kind === 'generic' ? null : { not: null } }),
        ...(isActive !== undefined && { isActive }),
        ...(minTier && { minTier }),
      },
      select: ADMIN_SELECT,
      orderBy: { createdAt: 'desc' },
      take: MAX_LIST_ITEMS,
    });
  }

  create(adminId: string, dto: CreateBotTemplateDto) {
    return this.prisma.botTemplate.create({
      data: { ...dto, createdById: adminId },
      select: ADMIN_SELECT,
    });
  }

  async update(id: string, dto: UpdateBotTemplateDto) {
    const { count } = await this.prisma.botTemplate.updateMany({ where: { id }, data: dto });
    if (count === 0) {
      throw new NotFoundException('Bot não encontrado');
    }
    return this.prisma.botTemplate.findUniqueOrThrow({ where: { id }, select: ADMIN_SELECT });
  }

  /** Campanhas já criadas continuam: `botTemplateId` vira nulo (onDelete SetNull). */
  async remove(id: string): Promise<void> {
    const { count } = await this.prisma.botTemplate.deleteMany({ where: { id } });
    if (count === 0) {
      throw new NotFoundException('Bot não encontrado');
    }
  }
}
