import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { BotTemplatesService, MAX_BOT_PRODUCTS } from './bot-templates.service';

const BOT = {
  id: 'bot-1',
  name: 'Ofertas Tech',
  body: 'Oferta {link}',
  categoryIds: ['cat-1'],
  platforms: ['TELEGRAM'],
  approvalMode: 'AUTOMATIC',
  intervalMinutes: 60,
  minPrice: null,
  maxPrice: 500,
  minDiscountPercent: 20,
  minRating: null,
  repeatCooldownHours: 24,
};

describe('BotTemplatesService', () => {
  let prisma: { botTemplate: Record<string, jest.Mock>; $transaction: jest.Mock };
  let tx: Record<string, Record<string, jest.Mock>>;
  let planAccess: {
    getPlanTier: jest.Mock;
    assertCanActivateBot: jest.Mock;
    assertCanUsePlatform: jest.Mock;
  };
  let service: BotTemplatesService;

  beforeEach(() => {
    tx = {
      socialConnection: {
        findFirst: jest.fn().mockResolvedValue({ id: 'conn-1', platform: 'TELEGRAM' }),
      },
      product: { findMany: jest.fn().mockResolvedValue([{ id: 'p1' }, { id: 'p2' }]) },
      contentTemplate: { create: jest.fn().mockResolvedValue({ id: 'tpl-1' }) },
      campaign: { create: jest.fn().mockResolvedValue({ id: 'camp-1', status: 'DRAFT' }) },
    };
    prisma = {
      botTemplate: {
        findFirst: jest.fn().mockResolvedValue(BOT),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      $transaction: jest.fn((fn: (t: unknown) => unknown) => fn(tx)),
    };
    planAccess = {
      getPlanTier: jest.fn().mockResolvedValue('PRO'),
      assertCanActivateBot: jest.fn().mockResolvedValue(undefined),
      assertCanUsePlatform: jest.fn().mockResolvedValue(undefined),
    };
    service = new BotTemplatesService(
      prisma as unknown as PrismaService,
      planAccess as unknown as PlanAccessService,
    );
  });

  const nothingCreated = () => {
    expect(tx.contentTemplate.create).not.toHaveBeenCalled();
    expect(tx.campaign.create).not.toHaveBeenCalled();
  };

  describe('visibilidade (404, nunca 403)', () => {
    it('bot alheio, inativo ou acima do tier: findFirst filtrado não acha -> 404', async () => {
      prisma.botTemplate.findFirst.mockResolvedValue(null);
      await expect(service.findVisible('user-b', 'bot-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.botTemplate.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'bot-1',
            isActive: true,
            OR: [{ ownerUserId: null }, { ownerUserId: 'user-b' }],
            minTier: { in: ['FREE', 'STARTER', 'PRO'] },
          },
        }),
      );
    });

    it('listagem do STARTER não pede tier PRO', async () => {
      planAccess.getPlanTier.mockResolvedValue('STARTER');
      await service.listVisible('u1');
      expect(prisma.botTemplate.findMany.mock.calls[0][0].where.minTier).toEqual({
        in: ['FREE', 'STARTER'],
      });
    });
  });

  describe('activate', () => {
    const activate = (dto: Record<string, unknown> = {}) =>
      service.activate('user-1', 'bot-1', { connectionId: 'conn-1', ...dto });

    it('cria ContentTemplate e Campaign DRAFT com os produtos aprovados das categorias', async () => {
      await expect(activate({ intervalMinutes: 90 })).resolves.toEqual({
        id: 'camp-1',
        status: 'DRAFT',
      });
      expect(tx.product.findMany).toHaveBeenCalledWith({
        where: { status: 'APPROVED', categoryId: { in: ['cat-1'] } },
        orderBy: { createdAt: 'desc' },
        take: MAX_BOT_PRODUCTS,
        select: { id: true },
      });
      expect(tx.contentTemplate.create).toHaveBeenCalledWith({
        data: { userId: 'user-1', name: BOT.name, body: BOT.body },
        select: { id: true },
      });
      const data = tx.campaign.create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        userId: 'user-1',
        botTemplateId: 'bot-1',
        templateId: 'tpl-1',
        connectionId: 'conn-1',
        intervalMinutes: 90,
        maxPrice: 500,
        minDiscountPercent: 20,
        products: { create: [{ productId: 'p1' }, { productId: 'p2' }] },
      });
      expect(data.status).toBeUndefined(); // default DRAFT do schema
    });

    it('sem assinatura válida: 403', async () => {
      planAccess.getPlanTier.mockResolvedValue(null);
      await expect(activate()).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('bot alheio: 404 sem criar nada', async () => {
      prisma.botTemplate.findFirst.mockResolvedValue(null);
      await expect(activate()).rejects.toBeInstanceOf(NotFoundException);
      nothingCreated();
    });

    it('override mais frouxo que o modelo: 400 sem criar nada', async () => {
      await expect(activate({ intervalMinutes: 30 })).rejects.toBeInstanceOf(BadRequestException);
      await expect(activate({ maxPrice: 900 })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('teto de bots (ou plano com 0): 403 de assertCanActivateBot, nada criado', async () => {
      planAccess.assertCanActivateBot.mockRejectedValue(
        new ForbiddenException('Seu plano não inclui bots prontos'),
      );
      await expect(activate()).rejects.toBeInstanceOf(ForbiddenException);
      expect(planAccess.assertCanActivateBot).toHaveBeenCalledWith('user-1', tx);
      nothingCreated();
    });

    it('conexão de outro usuário: 404, consulta escopada pelo dono', async () => {
      tx.socialConnection.findFirst.mockResolvedValue(null);
      await expect(activate()).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.socialConnection.findFirst).toHaveBeenCalledWith({
        where: { id: 'conn-1', userId: 'user-1' },
        select: { id: true, platform: true },
      });
      nothingCreated();
    });

    it('plataforma fora do plano: 403 do PlanAccessService', async () => {
      planAccess.assertCanUsePlatform.mockRejectedValue(new ForbiddenException());
      await expect(activate()).rejects.toBeInstanceOf(ForbiddenException);
      nothingCreated();
    });

    it('plataforma fora das do bot: 403', async () => {
      tx.socialConnection.findFirst.mockResolvedValue({ id: 'conn-1', platform: 'DISCORD' });
      await expect(activate()).rejects.toBeInstanceOf(ForbiddenException);
      nothingCreated();
    });

    it('sem produto aprovado nas categorias: 422', async () => {
      tx.product.findMany.mockResolvedValue([]);
      await expect(activate()).rejects.toBeInstanceOf(UnprocessableEntityException);
      nothingCreated();
    });
  });

  describe('admin', () => {
    it('update/remove de id inexistente: 404', async () => {
      prisma.botTemplate.updateMany.mockResolvedValue({ count: 0 });
      prisma.botTemplate.deleteMany.mockResolvedValue({ count: 0 });
      await expect(service.update('x', { name: 'n' })).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.remove('x')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('create grava o admin como autor', async () => {
      await service.create('admin-1', {
        name: 'n',
        description: 'd',
        body: 'b {link}',
        categoryIds: ['c'],
        platforms: ['TELEGRAM'],
        minTier: 'FREE',
        intervalMinutes: 30,
      });
      expect(prisma.botTemplate.create.mock.calls[0][0].data.createdById).toBe('admin-1');
    });
  });

  describe('listAll (admin) com filtros', () => {
    const whereOf = async (filters?: Record<string, unknown>) => {
      await service.listAll(filters);
      return prisma.botTemplate.findMany.mock.calls[0][0].where;
    };

    it('sem filtros: where vazio', async () => {
      expect(await whereOf()).toEqual({});
    });

    it('kind=generic e custom filtram por ownerUserId', async () => {
      expect(await whereOf({ kind: 'generic' })).toEqual({ ownerUserId: null });
      prisma.botTemplate.findMany.mockClear();
      expect(await whereOf({ kind: 'custom' })).toEqual({ ownerUserId: { not: null } });
    });

    it('isActive=false não é ignorado', async () => {
      expect(await whereOf({ isActive: false })).toEqual({ isActive: false });
    });

    it('filtros combinados', async () => {
      expect(await whereOf({ kind: 'custom', isActive: true, minTier: 'PRO' })).toEqual({
        ownerUserId: { not: null },
        isActive: true,
        minTier: 'PRO',
      });
    });

    it('mantém o teto e traz do dono só id e name', async () => {
      await service.listAll({});
      const args = prisma.botTemplate.findMany.mock.calls[0][0];
      expect(args.take).toBeDefined();
      expect(args.select.owner).toEqual({ select: { id: true, name: true } });
    });
  });
});
