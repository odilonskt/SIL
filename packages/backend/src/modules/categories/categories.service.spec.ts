import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CategoriesService } from './categories.service';
import { PrismaService } from '../shared/prisma/prisma.service';

interface PrismaMock {
  category: {
    findUnique: jest.Mock;
    findMany: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
}

describe('CategoriesService', () => {
  let service: CategoriesService;
  let prisma: PrismaMock;

  beforeEach(async () => {
    prisma = {
      category: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [CategoriesService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<CategoriesService>(CategoriesService);
  });

  describe('create', () => {
    it('rejeita uma categoria com nome duplicado', async () => {
      prisma.category.findUnique.mockResolvedValue({ id: 'existing' });

      await expect(service.create({ name: 'Eletrônicos' })).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.category.create).not.toHaveBeenCalled();
    });

    it('cria a categoria quando o nome ainda não existe', async () => {
      prisma.category.findUnique.mockResolvedValue(null);
      prisma.category.create.mockResolvedValue({ id: 'new-id', name: 'Eletrônicos' });

      const result = await service.create({ name: 'Eletrônicos' });

      expect(result).toEqual({ id: 'new-id', name: 'Eletrônicos' });
    });
  });

  describe('findOne', () => {
    it('lança NotFoundException quando a categoria não existe', async () => {
      prisma.category.findUnique.mockResolvedValue(null);

      await expect(service.findOne('missing-id')).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('lança NotFoundException quando a categoria não existe', async () => {
      prisma.category.findUnique.mockResolvedValue(null);

      await expect(service.remove('missing-id')).rejects.toThrow(NotFoundException);
    });

    it('impede remover uma categoria com produtos vinculados', async () => {
      prisma.category.findUnique.mockResolvedValue({
        id: 'cat-1',
        _count: { products: 3 },
      });

      await expect(service.remove('cat-1')).rejects.toThrow(ConflictException);
      expect(prisma.category.delete).not.toHaveBeenCalled();
    });

    it('remove uma categoria sem produtos vinculados', async () => {
      prisma.category.findUnique.mockResolvedValue({
        id: 'cat-1',
        _count: { products: 0 },
      });
      prisma.category.delete.mockResolvedValue({ id: 'cat-1' });

      const result = await service.remove('cat-1');

      expect(prisma.category.delete).toHaveBeenCalledWith({ where: { id: 'cat-1' } });
      expect(result).toEqual({ message: 'Categoria removida com sucesso' });
    });
  });
});
