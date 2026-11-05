import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ContentTemplatesService } from './content-templates.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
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
  let planAccess: { assertCanCreateTemplate: jest.Mock };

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
    planAccess = { assertCanCreateTemplate: jest.fn().mockResolvedValue(undefined) };

    service = new ContentTemplatesService(
      prisma as unknown as PrismaService,
      planAccess as unknown as PlanAccessService,
    );
  });

  describe('create', () => {
    it('cria quando o body só usa variáveis do conjunto fechado', async () => {
      prisma.contentTemplate.create.mockResolvedValue({ id: 't1' });

      await service.create('user-1', { name: 'x', body: '{nome} {link}' });

      expect(planAccess.assertCanCreateTemplate).toHaveBeenCalledWith('user-1');
      expect(prisma.contentTemplate.create).toHaveBeenCalledWith({
        data: { userId: 'user-1', name: 'x', body: '{nome} {link}' },
      });
    });

    it('recusa 400 e nada é salvo quando o body usa variável fora do conjunto fechado', async () => {
      await expect(
        service.create('user-1', { name: 'x', body: '{variavel_inexistente}' }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.contentTemplate.create).not.toHaveBeenCalled();
      expect(planAccess.assertCanCreateTemplate).not.toHaveBeenCalled();
    });

    it('recusa a sintaxe antiga de chave dupla', async () => {
      await expect(
        service.create('user-1', { name: 'x', body: '{{productName}}' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.contentTemplate.create).not.toHaveBeenCalled();
    });

    it('a mensagem de erro lista as variáveis válidas', async () => {
      await expect(service.create('user-1', { name: 'x', body: '{foo}' })).rejects.toMatchObject({
        message: expect.stringContaining('nome'),
      });
    });

    it('403 e nada é salvo quando o limite de templates do plano foi atingido', async () => {
      planAccess.assertCanCreateTemplate.mockRejectedValue(
        new ForbiddenException('Limite de 5 templates do seu plano atingido'),
      );

      await expect(
        service.create('user-1', { name: 'x', body: '{nome} {link}' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.contentTemplate.create).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('escopa por userId', async () => {
      prisma.contentTemplate.findMany.mockResolvedValue([]);
      await service.findAll('user-1');
      expect(prisma.contentTemplate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'user-1' } }),
      );
    });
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

    it('recusa 400 e não escreve quando o novo body usa variável desconhecida', async () => {
      await expect(
        service.update('user-1', 't1', { body: '{variavel_inexistente}' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.contentTemplate.updateMany).not.toHaveBeenCalled();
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

  describe('getOwnedForUse (prévia/campanha)', () => {
    it('404 pra template de outro usuário (nunca 403, não revela existência)', async () => {
      prisma.contentTemplate.findFirst.mockResolvedValue(null);

      await expect(service.getOwnedForUse('user-2', 't1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.contentTemplate.findFirst).toHaveBeenCalledWith({
        where: { id: 't1', userId: 'user-2' },
      });
    });

    it('400 quando o template não tem {link} (todo canal é canal de venda)', async () => {
      prisma.contentTemplate.findFirst.mockResolvedValue({
        id: 't1',
        userId: 'user-1',
        body: '{nome} sem link',
      });

      await expect(service.getOwnedForUse('user-1', 't1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('devolve o template quando tem {link} e pertence ao usuário', async () => {
      const template = { id: 't1', userId: 'user-1', body: '{nome} {link}' };
      prisma.contentTemplate.findFirst.mockResolvedValue(template);

      await expect(service.getOwnedForUse('user-1', 't1')).resolves.toEqual(template);
    });
  });
});
