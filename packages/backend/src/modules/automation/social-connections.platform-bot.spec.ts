import { ConflictException, ForbiddenException } from '@nestjs/common';
import { SocialConnectionsService } from './social-connections.service';

// BR-CHAN-019: conexão pelo bot da plataforma e revogação quando o bot sai do chat.
describe('SocialConnectionsService: bot da plataforma (BR-CHAN-019)', () => {
  let service: SocialConnectionsService;
  let prisma: {
    socialConnection: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    auditLog: { create: jest.Mock };
    $transaction: jest.Mock;
  };
  let planAccess: { assertCanUsePlatform: jest.Mock; assertCanCreateConnection: jest.Mock };
  const crypto = { encrypt: jest.fn((v: string) => `enc(${v})`), decrypt: jest.fn() };

  beforeEach(() => {
    prisma = {
      socialConnection: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'c1' }),
        update: jest.fn().mockResolvedValue({}),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      // Função: o próprio mock faz o papel do `tx`. Lista (revogação): resolve as operações já criadas.
      $transaction: jest.fn((arg: unknown) =>
        typeof arg === 'function' ? arg(prisma) : Promise.all(arg as Promise<unknown>[]),
      ),
    };
    planAccess = {
      assertCanUsePlatform: jest.fn().mockResolvedValue(undefined),
      assertCanCreateConnection: jest.fn().mockResolvedValue(undefined),
    };
    service = new SocialConnectionsService(prisma as never, crypto as never, planAccess as never);
  });

  describe('connectViaPlatformBot', () => {
    it('cria a conexão só com o chat: sem token na credencial e com a marca do bot da plataforma', async () => {
      const result = await service.connectViaPlatformBot('u1', 'TELEGRAM', '-100', 'Ofertas');

      expect(result).toEqual({ id: 'c1', alreadyConnected: false });
      const { data } = prisma.socialConnection.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(data).toMatchObject({
        userId: 'u1',
        platform: 'TELEGRAM',
        label: 'Ofertas',
        viaPlatformBot: true,
        platformChatId: '-100',
      });
      expect(crypto.encrypt).toHaveBeenCalledWith(
        JSON.stringify({ viaPlatformBot: true, chatId: '-100' }),
      );
      expect(JSON.stringify(data)).not.toMatch(/botToken/);
      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'SOCIAL_CONNECTION_CREATED', userId: 'u1' }),
      });
    });

    it('não exige o recurso de bot próprio (esse caminho é o padrão)', async () => {
      await service.connectViaPlatformBot('u1', 'TELEGRAM', '-100', 'x');

      expect(planAccess.assertCanUsePlatform).toHaveBeenCalledWith('u1', 'TELEGRAM');
      expect(planAccess.assertCanCreateConnection).toHaveBeenCalled();
    });

    it('chat de outro dono: o administrador atual assume, a conexão antiga é desativada e auditada', async () => {
      prisma.socialConnection.findUnique.mockResolvedValue({
        id: 'c9',
        userId: 'outro',
        isActive: true,
      });

      await expect(service.connectViaPlatformBot('u1', 'TELEGRAM', '-100', 'x')).resolves.toEqual({
        id: 'c1',
        alreadyConnected: false,
      });

      expect(prisma.socialConnection.update).toHaveBeenCalledWith({
        where: { id: 'c9' },
        data: { isActive: false, platformChatId: null },
      });
      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'SOCIAL_CONNECTION_REVOKED',
          entityId: 'c9',
          userId: 'outro',
        }),
      });
      expect(prisma.socialConnection.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ userId: 'u1', platformChatId: '-100' }),
        select: { id: true },
      });
    });

    it('a assunção também respeita o teto do plano de quem assume', async () => {
      prisma.socialConnection.findUnique.mockResolvedValue({
        id: 'c9',
        userId: 'outro',
        isActive: true,
      });
      planAccess.assertCanCreateConnection.mockRejectedValue(new ForbiddenException('limite'));

      await expect(
        service.connectViaPlatformBot('u1', 'TELEGRAM', '-100', 'x'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('chat já conectado à mesma conta é idempotente', async () => {
      prisma.socialConnection.findUnique.mockResolvedValue({
        id: 'c1',
        userId: 'u1',
        isActive: true,
      });

      await expect(service.connectViaPlatformBot('u1', 'TELEGRAM', '-100', 'x')).resolves.toEqual({
        id: 'c1',
        alreadyConnected: true,
      });
      expect(prisma.socialConnection.create).not.toHaveBeenCalled();
    });

    it('conexão pausada porque o bot saiu é reativada, sem consumir o teto de novo', async () => {
      prisma.socialConnection.findUnique.mockResolvedValue({
        id: 'c1',
        userId: 'u1',
        isActive: false,
      });

      await expect(
        service.connectViaPlatformBot('u1', 'TELEGRAM', '-100', 'Novo'),
      ).resolves.toEqual({ id: 'c1', alreadyConnected: false });
      expect(prisma.socialConnection.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: expect.objectContaining({ isActive: true, label: 'Novo' }),
      });
      expect(planAccess.assertCanCreateConnection).not.toHaveBeenCalled();
    });

    it('limite do plano: 403 e nada é criado', async () => {
      planAccess.assertCanCreateConnection.mockRejectedValue(new ForbiddenException('limite'));

      await expect(
        service.connectViaPlatformBot('u1', 'TELEGRAM', '-100', 'x'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.socialConnection.create).not.toHaveBeenCalled();
    });

    it('plataforma fora do plano: 403 antes de qualquer escrita', async () => {
      planAccess.assertCanUsePlatform.mockRejectedValue(new ForbiddenException('fora do plano'));

      await expect(
        service.connectViaPlatformBot('u1', 'TELEGRAM', '-100', 'x'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('corrida pelo mesmo chat: o índice único (P2002) vira 409', async () => {
      prisma.socialConnection.create.mockRejectedValue(
        Object.assign(new Error('unique'), { code: 'P2002' }),
      );

      await expect(
        service.connectViaPlatformBot('u1', 'TELEGRAM', '-100', 'x'),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('revokePlatformBotChat', () => {
    it('pausa só as conexões ativas feitas pelo bot da plataforma naquele chat e audita', async () => {
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'c1', userId: 'u1' }]);

      await expect(service.revokePlatformBotChat('TELEGRAM', '-100')).resolves.toBe(1);

      expect(prisma.socialConnection.findMany).toHaveBeenCalledWith({
        where: {
          platform: 'TELEGRAM',
          platformChatId: '-100',
          viaPlatformBot: true,
          isActive: true,
        },
        select: { id: true, userId: true },
      });
      expect(prisma.socialConnection.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { isActive: false },
      });
      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'SOCIAL_CONNECTION_REVOKED', entityId: 'c1' }),
      });
    });

    it('chat sem conexão do bot: não faz nada', async () => {
      await expect(service.revokePlatformBotChat('TELEGRAM', '-100')).resolves.toBe(0);
      expect(prisma.socialConnection.update).not.toHaveBeenCalled();
    });
  });
});
