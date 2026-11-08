import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { FeedbackService } from './feedback.service';
import { PrismaService } from '../shared/prisma/prisma.service';

interface PrismaMock {
  product: { findUnique: jest.Mock };
  feedback: {
    findFirst: jest.Mock;
    findUnique: jest.Mock;
    findMany: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
    count: jest.Mock;
    aggregate: jest.Mock;
  };
  feedbackLike: {
    findUnique: jest.Mock;
    create: jest.Mock;
    delete: jest.Mock;
    count: jest.Mock;
  };
  user: { findUnique: jest.Mock };
}

describe('FeedbackService', () => {
  let service: FeedbackService;
  let prisma: PrismaMock;

  beforeEach(async () => {
    prisma = {
      product: { findUnique: jest.fn() },
      feedback: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
        aggregate: jest.fn(),
      },
      feedbackLike: {
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      user: { findUnique: jest.fn() },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [FeedbackService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<FeedbackService>(FeedbackService);
  });

  describe('create', () => {
    it('rejeita quando o produto não existe', async () => {
      prisma.product.findUnique.mockResolvedValue(null);

      await expect(
        service.create('user-1', { productId: 'missing', rating: 5, comment: 'ok' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('impede um segundo feedback do mesmo usuário pro mesmo produto', async () => {
      prisma.product.findUnique.mockResolvedValue({ id: 'prod-1' });
      prisma.feedback.findFirst.mockResolvedValue({ id: 'existing-feedback' });

      await expect(
        service.create('user-1', { productId: 'prod-1', rating: 5, comment: 'ok' }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.feedback.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('rejeita quando o feedback não é do usuário autenticado', async () => {
      prisma.feedback.findUnique.mockResolvedValue({ userId: 'other-user' });

      await expect(service.update('fb-1', 'user-1', { comment: 'editado' })).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.feedback.update).not.toHaveBeenCalled();
    });

    it('permite quando o feedback é do próprio usuário', async () => {
      prisma.feedback.findUnique.mockResolvedValue({ userId: 'user-1' });
      prisma.feedback.update.mockResolvedValue({ id: 'fb-1', comment: 'editado' });

      await service.update('fb-1', 'user-1', { comment: 'editado' });

      expect(prisma.feedback.update).toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('rejeita quando não é o dono nem admin', async () => {
      prisma.feedback.findUnique.mockResolvedValue({ userId: 'other-user' });
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });

      await expect(service.remove('fb-1', 'user-1')).rejects.toThrow(ForbiddenException);
      expect(prisma.feedback.delete).not.toHaveBeenCalled();
    });

    it('permite quando o usuário é admin, mesmo não sendo o dono', async () => {
      prisma.feedback.findUnique.mockResolvedValue({ userId: 'other-user' });
      prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
      prisma.feedback.delete.mockResolvedValue({ id: 'fb-1' });

      await service.remove('fb-1', 'admin-1');

      expect(prisma.feedback.delete).toHaveBeenCalledWith({ where: { id: 'fb-1' } });
    });

    it('permite quando é o próprio dono', async () => {
      prisma.feedback.findUnique.mockResolvedValue({ userId: 'user-1' });
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      prisma.feedback.delete.mockResolvedValue({ id: 'fb-1' });

      await service.remove('fb-1', 'user-1');

      expect(prisma.feedback.delete).toHaveBeenCalled();
    });
  });

  describe('toggleLike', () => {
    it('lança NotFoundException quando o feedback não existe', async () => {
      prisma.feedback.findUnique.mockResolvedValue(null);

      await expect(service.toggleLike('user-1', 'missing-fb')).rejects.toThrow(NotFoundException);
    });

    it('curte quando ainda não existe curtida do usuário', async () => {
      prisma.feedback.findUnique.mockResolvedValue({ id: 'fb-1' });
      prisma.feedbackLike.findUnique.mockResolvedValue(null);
      prisma.feedbackLike.count.mockResolvedValue(3);

      const result = await service.toggleLike('user-1', 'fb-1');

      expect(prisma.feedbackLike.create).toHaveBeenCalledWith({
        data: { userId: 'user-1', feedbackId: 'fb-1' },
      });
      expect(prisma.feedbackLike.delete).not.toHaveBeenCalled();
      expect(result).toEqual({ liked: true, likesCount: 3 });
    });

    it('descurte quando já existia curtida do usuário', async () => {
      prisma.feedback.findUnique.mockResolvedValue({ id: 'fb-1' });
      prisma.feedbackLike.findUnique.mockResolvedValue({ id: 'like-1' });
      prisma.feedbackLike.count.mockResolvedValue(2);

      const result = await service.toggleLike('user-1', 'fb-1');

      expect(prisma.feedbackLike.delete).toHaveBeenCalledWith({
        where: { id: 'like-1' },
      });
      expect(prisma.feedbackLike.create).not.toHaveBeenCalled();
      expect(result).toEqual({ liked: false, likesCount: 2 });
    });
  });

  describe('findAll', () => {
    it('reduz likes pra um booleano likedByMe em vez de expor a lista de curtidas', async () => {
      prisma.feedback.findMany.mockResolvedValue([
        { id: 'fb-1', likes: [{ id: 'like-1' }], _count: { likes: 5 } },
        { id: 'fb-2', likes: [], _count: { likes: 0 } },
      ]);
      prisma.feedback.count.mockResolvedValue(2);

      const result = await service.findAll('viewer-1', 1, 10);

      expect(result.feedbacks[0]).toEqual({
        id: 'fb-1',
        likedByMe: true,
        _count: { likes: 5 },
      });
      expect(result.feedbacks[1].likedByMe).toBe(false);
      expect(result.feedbacks[0]).not.toHaveProperty('likes');
    });
  });

  describe('minimização de resposta (#35)', () => {
    const MIN_PRODUCT = { select: { id: true, name: true } };
    const APPROVED = { status: 'APPROVED' };

    it('create: product mínimo e só _count.likes (sem linhas de curtida)', async () => {
      prisma.product.findUnique.mockResolvedValue({ id: 'prod-1' });
      prisma.feedback.findFirst.mockResolvedValue(null);
      prisma.feedback.create.mockResolvedValue({ id: 'fb-1' });

      await service.create('user-1', { productId: 'prod-1', rating: 5, comment: 'ok' });

      const { include } = prisma.feedback.create.mock.calls[0][0];
      expect(include.product).toEqual(MIN_PRODUCT);
      expect(include).not.toHaveProperty('likes');
      expect(include._count).toEqual({ select: { likes: true } });
    });

    it('update: product mínimo e só _count.likes (sem linhas de curtida)', async () => {
      prisma.feedback.findUnique.mockResolvedValue({ userId: 'user-1' });
      prisma.feedback.update.mockResolvedValue({ id: 'fb-1' });

      await service.update('fb-1', 'user-1', { comment: 'editado' });

      const { include } = prisma.feedback.update.mock.calls[0][0];
      expect(include.product).toEqual(MIN_PRODUCT);
      expect(include).not.toHaveProperty('likes');
      expect(include._count).toEqual({ select: { likes: true } });
    });

    it('findAll: product mínimo e só feedback de produto APPROVED (lista e total)', async () => {
      prisma.feedback.findMany.mockResolvedValue([]);
      prisma.feedback.count.mockResolvedValue(0);

      await service.findAll('viewer-1', 1, 10, 'prod-pendente');

      const args = prisma.feedback.findMany.mock.calls[0][0];
      expect(args.include.product).toEqual(MIN_PRODUCT);
      expect(args.where).toEqual({ productId: 'prod-pendente', product: APPROVED });
      expect(prisma.feedback.count).toHaveBeenCalledWith({
        where: { productId: 'prod-pendente', product: APPROVED },
      });
    });

    it('findOne: product mínimo, sem quem curtiu, e só de produto APPROVED', async () => {
      prisma.feedback.findUnique.mockResolvedValue({ id: 'fb-1' });

      await service.findOne('fb-1');

      const args = prisma.feedback.findUnique.mock.calls[0][0];
      expect(args.where).toEqual({ id: 'fb-1', product: APPROVED });
      expect(args.include.product).toEqual(MIN_PRODUCT);
      expect(args.include).not.toHaveProperty('likes');
      expect(args.include._count).toEqual({ select: { likes: true } });
    });

    it('findOne: feedback de produto não aprovado responde 404', async () => {
      prisma.feedback.findUnique.mockResolvedValue(null);

      await expect(service.findOne('fb-pendente')).rejects.toThrow(NotFoundException);
    });

    it('toggleLike: só enxerga feedback de produto APPROVED e não grava nada senão', async () => {
      prisma.feedback.findUnique.mockResolvedValue(null);

      await expect(service.toggleLike('user-1', 'fb-pendente')).rejects.toThrow(NotFoundException);

      expect(prisma.feedback.findUnique).toHaveBeenCalledWith({
        where: { id: 'fb-pendente', product: APPROVED },
        select: { id: true },
      });
      expect(prisma.feedbackLike.create).not.toHaveBeenCalled();
      expect(prisma.feedbackLike.delete).not.toHaveBeenCalled();
    });

    it('getStats: recentFeedbacks só de produto APPROVED e com product mínimo', async () => {
      prisma.feedback.count.mockResolvedValue(0);
      prisma.feedbackLike.count.mockResolvedValue(0);
      prisma.feedback.aggregate.mockResolvedValue({ _avg: { rating: null } });
      prisma.feedback.findMany.mockResolvedValue([]);

      await service.getStats();

      const args = prisma.feedback.findMany.mock.calls[0][0];
      expect(args.where).toEqual({ product: APPROVED });
      expect(args.include.product).toEqual(MIN_PRODUCT);
    });
  });
});
