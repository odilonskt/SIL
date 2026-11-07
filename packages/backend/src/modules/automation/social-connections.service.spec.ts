import { ConflictException, NotFoundException } from '@nestjs/common';
import { SocialConnectionsService } from './social-connections.service';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PrismaService } from '../shared/prisma/prisma.service';

interface PrismaMock {
  socialConnection: {
    create: jest.Mock;
    findMany: jest.Mock;
    findFirst: jest.Mock;
    updateMany: jest.Mock;
    deleteMany: jest.Mock;
  };
  salesPostTarget: { count: jest.Mock };
  campaign: { count: jest.Mock };
}

describe('SocialConnectionsService', () => {
  let service: SocialConnectionsService;
  let prisma: PrismaMock;
  let credentialCrypto: { encrypt: jest.Mock; decrypt: jest.Mock };

  beforeEach(() => {
    prisma = {
      socialConnection: {
        create: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      salesPostTarget: { count: jest.fn().mockResolvedValue(0) },
      campaign: { count: jest.fn().mockResolvedValue(0) },
    };
    credentialCrypto = {
      encrypt: jest.fn((value: string) => `enc(${value})`),
      decrypt: jest.fn(),
    };

    service = new SocialConnectionsService(
      prisma as unknown as PrismaService,
      credentialCrypto as unknown as CredentialCryptoService,
    );
  });

  describe('update', () => {
    it('atualiza e recifra a credencial quando a conexão pertence ao usuário', async () => {
      prisma.socialConnection.updateMany.mockResolvedValue({ count: 1 });
      prisma.socialConnection.findFirst.mockResolvedValue({ id: 'c1', platform: 'TELEGRAM' });

      const result = await service.update('user-1', 'c1', { credential: 'novo-token' });

      expect(prisma.socialConnection.updateMany).toHaveBeenCalledWith({
        where: { id: 'c1', userId: 'user-1' },
        data: { credential: 'enc(novo-token)' },
      });
      expect(result).toEqual({ id: 'c1', platform: 'TELEGRAM' });
    });

    it('lança 404 ao tentar atualizar conexão de outro usuário', async () => {
      prisma.socialConnection.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.update('user-2', 'c1', { label: 'x' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('lança 404 ao tentar atualizar conexão inexistente', async () => {
      prisma.socialConnection.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.update('user-1', 'inexistente', { label: 'x' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('remove quando a conexão pertence ao usuário', async () => {
      prisma.socialConnection.deleteMany.mockResolvedValue({ count: 1 });

      const result = await service.remove('user-1', 'c1');

      expect(prisma.socialConnection.deleteMany).toHaveBeenCalledWith({
        where: { id: 'c1', userId: 'user-1' },
      });
      expect(result).toEqual({ message: 'Conexão removida com sucesso' });
    });

    it('lança 404 ao tentar remover conexão de outro usuário', async () => {
      prisma.socialConnection.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.remove('user-2', 'c1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lança 404 ao tentar remover conexão inexistente', async () => {
      prisma.socialConnection.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.remove('user-1', 'inexistente')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    describe('conexão em uso (#70)', () => {
      it('devolve 409 e não apaga nada quando o canal tem envio agendado ou campanha ativa', async () => {
        prisma.salesPostTarget.count.mockResolvedValue(2);

        await expect(service.remove('user-1', 'c1')).rejects.toBeInstanceOf(ConflictException);

        expect(prisma.socialConnection.deleteMany).not.toHaveBeenCalled();
      });

      it('a checagem é feita com o usuário e o canal da requisição (regra completa em connection-usage.spec)', async () => {
        prisma.socialConnection.deleteMany.mockResolvedValue({ count: 1 });

        await service.remove('user-1', 'c1');

        expect(prisma.salesPostTarget.count).toHaveBeenCalledWith(
          expect.objectContaining({ where: expect.objectContaining({ connectionId: 'c1' }) }),
        );
        expect(prisma.campaign.count).toHaveBeenCalledWith({
          where: { connectionId: 'c1', userId: 'user-1', status: 'ACTIVE' },
        });
      });
    });
  });
});
