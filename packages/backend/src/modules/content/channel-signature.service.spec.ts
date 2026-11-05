import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ChannelSignatureService } from './channel-signature.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';

interface PrismaMock {
  channelSignature: {
    create: jest.Mock;
    findMany: jest.Mock;
    findFirst: jest.Mock;
    updateMany: jest.Mock;
    deleteMany: jest.Mock;
  };
  socialConnection: { findFirst: jest.Mock };
}

describe('ChannelSignatureService', () => {
  let service: ChannelSignatureService;
  let prisma: PrismaMock;
  let planAccess: { assertCanCreateChannelSignature: jest.Mock };

  beforeEach(() => {
    prisma = {
      channelSignature: {
        create: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      socialConnection: { findFirst: jest.fn() },
    };
    planAccess = { assertCanCreateChannelSignature: jest.fn().mockResolvedValue(undefined) };

    service = new ChannelSignatureService(
      prisma as unknown as PrismaService,
      planAccess as unknown as PlanAccessService,
    );
  });

  describe('create', () => {
    it('recusa 400 (e nada é salvo) quando o corpo contém {link}', async () => {
      await expect(
        service.create('user-1', { body: 'Siga a gente! {link}', platform: 'TELEGRAM' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.channelSignature.create).not.toHaveBeenCalled();
    });

    it.each(['{preco}', '{preco_original}', '{desconto}'])(
      'recusa 400 quando o corpo contém %s (variável de preço)',
      async (variable) => {
        await expect(
          service.create('user-1', { body: `Promoção: ${variable}`, platform: 'TELEGRAM' }),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(prisma.channelSignature.create).not.toHaveBeenCalled();
      },
    );

    it('aceita um corpo sem link/preço, amarrado a uma platform', async () => {
      prisma.channelSignature.create.mockResolvedValue({ id: 's1' });

      await service.create('user-1', { body: 'Siga @minhaloja', platform: 'TELEGRAM' });

      expect(prisma.channelSignature.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          body: 'Siga @minhaloja',
          connectionId: null,
          platform: 'TELEGRAM',
        },
      });
    });

    it('404 quando a connectionId informada não pertence ao usuário', async () => {
      prisma.socialConnection.findFirst.mockResolvedValue(null);

      await expect(
        service.create('user-1', { body: 'Siga a gente', connectionId: 'conn-de-outro' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.channelSignature.create).not.toHaveBeenCalled();
    });

    it('aceita quando a connectionId pertence ao usuário', async () => {
      prisma.socialConnection.findFirst.mockResolvedValue({ id: 'conn-1' });
      prisma.channelSignature.create.mockResolvedValue({ id: 's1' });

      await service.create('user-1', { body: 'Siga a gente', connectionId: 'conn-1' });

      expect(prisma.socialConnection.findFirst).toHaveBeenCalledWith({
        where: { id: 'conn-1', userId: 'user-1' },
        select: { id: true },
      });
      expect(prisma.channelSignature.create).toHaveBeenCalled();
    });

    it('403 e nada é salvo quando o limite de assinaturas do plano foi atingido', async () => {
      planAccess.assertCanCreateChannelSignature.mockRejectedValue(
        new ForbiddenException('Limite de 2 assinaturas de canal do seu plano atingido'),
      );

      await expect(
        service.create('user-1', { body: 'Siga a gente', platform: 'TELEGRAM' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.channelSignature.create).not.toHaveBeenCalled();
    });
  });

  describe('findAll/update/remove — escopo por userId', () => {
    it('findAll filtra por userId', async () => {
      prisma.channelSignature.findMany.mockResolvedValue([]);
      await service.findAll('user-1');
      expect(prisma.channelSignature.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'user-1' } }),
      );
    });

    it('update: 404 pra assinatura de outro usuário', async () => {
      prisma.channelSignature.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.update('user-2', 's1', { body: 'novo texto' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('update: recusa corpo com {link}', async () => {
      await expect(service.update('user-1', 's1', { body: 'novo {link}' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.channelSignature.updateMany).not.toHaveBeenCalled();
    });

    it('remove: 404 pra assinatura de outro usuário', async () => {
      prisma.channelSignature.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.remove('user-2', 's1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('resolveForTarget — mais específico vence (design.md D4)', () => {
    it('usa a assinatura da connectionId quando ela existe, mesmo com assinatura de platform também cadastrada', async () => {
      prisma.channelSignature.findFirst.mockImplementation(({ where }) => {
        if (where.connectionId) return Promise.resolve({ body: 'assinatura da conexão' });
        return Promise.resolve({ body: 'assinatura da plataforma' });
      });

      const result = await service.resolveForTarget('user-1', {
        connectionId: 'conn-1',
        platform: 'TELEGRAM',
      });

      expect(result).toBe('assinatura da conexão');
    });

    it('cai pra assinatura da platform quando não há assinatura pra essa connectionId', async () => {
      prisma.channelSignature.findFirst.mockImplementation(({ where }) => {
        if (where.connectionId) return Promise.resolve(null);
        return Promise.resolve({ body: 'assinatura da plataforma' });
      });

      const result = await service.resolveForTarget('user-1', {
        connectionId: 'conn-sem-assinatura',
        platform: 'TELEGRAM',
      });

      expect(result).toBe('assinatura da plataforma');
    });

    it('string vazia quando não há nenhuma assinatura', async () => {
      prisma.channelSignature.findFirst.mockResolvedValue(null);

      const result = await service.resolveForTarget('user-1', { platform: 'TELEGRAM' });

      expect(result).toBe('');
    });
  });
});
