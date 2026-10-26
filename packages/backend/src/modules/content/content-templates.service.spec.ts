import { NotFoundException } from '@nestjs/common';
import { ContentTemplatesService } from './content-templates.service';
import { PrismaService } from '../shared/prisma/prisma.service';

interface PrismaMock {
  contentTemplate: {
    create: jest.Mock;
    findMany: jest.Mock;
    findFirst: jest.Mock;
    updateMany: jest.Mock;
    deleteMany: jest.Mock;
  };
}

describe('ContentTemplatesService', () => {
  let service: ContentTemplatesService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = {
      contentTemplate: {
        create: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
    };

    service = new ContentTemplatesService(prisma as unknown as PrismaService);
  });

  describe('update', () => {
    it('atualiza e retorna o template quando pertence ao usuário', async () => {
      prisma.contentTemplate.updateMany.mockResolvedValue({ count: 1 });
      prisma.contentTemplate.findFirst.mockResolvedValue({ id: 't1', userId: 'user-1', name: 'x' });

      const result = await service.update('user-1', 't1', { name: 'x' });

      expect(prisma.contentTemplate.updateMany).toHaveBeenCalledWith({
        where: { id: 't1', userId: 'user-1' },
        data: { name: 'x' },
      });
      expect(result).toEqual({ id: 't1', userId: 'user-1', name: 'x' });
    });

    it('lança 404 ao tentar atualizar template de outro usuário', async () => {
      prisma.contentTemplate.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.update('user-2', 't1', { name: 'x' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('lança 404 ao tentar atualizar template inexistente', async () => {
      prisma.contentTemplate.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.update('user-1', 'inexistente', { name: 'x' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('remove quando o template pertence ao usuário', async () => {
      prisma.contentTemplate.deleteMany.mockResolvedValue({ count: 1 });

      const result = await service.remove('user-1', 't1');

      expect(prisma.contentTemplate.deleteMany).toHaveBeenCalledWith({
        where: { id: 't1', userId: 'user-1' },
      });
      expect(result).toEqual({ message: 'Template removido com sucesso' });
    });

    it('lança 404 ao tentar remover template de outro usuário', async () => {
      prisma.contentTemplate.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.remove('user-2', 't1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lança 404 ao tentar remover template inexistente', async () => {
      prisma.contentTemplate.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.remove('user-1', 'inexistente')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
