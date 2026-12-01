import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { SocialConnectionsService } from './social-connections.service';

describe('SocialConnectionsService brand', () => {
  afterEach(() => jest.restoreAllMocks());

  it('mensagem de teste do Discord usa SIL', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);
    const prisma: Record<string, unknown> = {
      auditLog: { create: jest.fn() },
      socialConnection: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    const crypto = { encrypt: jest.fn().mockReturnValue('enc') };
    const planAccess = { assertCanCreateConnection: jest.fn().mockResolvedValue(undefined) };
    const service = new SocialConnectionsService(
      prisma as never,
      crypto as never,
      planAccess as never,
    );

    await service.createOrUpdate('u1', {
      provider: 'discord',
      credential: { webhookUrl: 'https://discord.com/api/webhooks/1/token' },
    } as never);

    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.content).toContain('SIL');
    expect(body.content).not.toMatch(/feedback/i);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: 'manual' });
  });

  it.each([
    'http://localhost:9000/hook',
    'https://169.254.169.254/api/webhooks/1/x',
    'https://discord.com.evil.example/api/webhooks/1/x',
  ])(
    'webhook fora do Discord (%s): 400 sem requisição de saída nem gravação (#28)',
    async (webhookUrl) => {
      const fetchMock = jest.spyOn(global, 'fetch');
      const prisma = {
        auditLog: { create: jest.fn() },
        socialConnection: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
      };
      const service = new SocialConnectionsService(
        prisma as never,
        { encrypt: jest.fn() } as never,
        { assertCanCreateConnection: jest.fn() } as never,
      );

      await expect(
        service.createOrUpdate('u1', { provider: 'discord', credential: { webhookUrl } } as never),
      ).rejects.toThrow(BadRequestException);

      expect(fetchMock).not.toHaveBeenCalled();
      expect(prisma.socialConnection.create).not.toHaveBeenCalled();
    },
  );
});

describe('SocialConnectionsService.delete (#70)', () => {
  const build = ({ owned = true, scheduled = 0, active = 0 } = {}) => {
    const prisma = {
      auditLog: { create: jest.fn() },
      socialConnection: {
        findFirst: jest.fn().mockResolvedValue(owned ? { id: 'c1' } : null),
        delete: jest.fn().mockResolvedValue({ id: 'c1' }),
      },
      salesPostTarget: { count: jest.fn().mockResolvedValue(scheduled) },
      campaign: {
        count: jest.fn().mockResolvedValue(active),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      offerMonitor: { count: jest.fn().mockResolvedValue(0) },
    };
    const service = new SocialConnectionsService(
      prisma as never,
      { encrypt: jest.fn() } as never,
      { assertCanCreateConnection: jest.fn() } as never,
    );
    return { service, prisma };
  };

  it.each([
    ['envio agendado', { scheduled: 1 }],
    ['campanha ativa', { active: 1 }],
  ])('devolve 409 e não audita nem apaga com %s', async (_nome, usage) => {
    const { service, prisma } = build(usage);

    await expect(service.delete('user-1', 'c1')).rejects.toBeInstanceOf(ConflictException);

    expect(prisma.auditLog.create).not.toHaveBeenCalled();
    expect(prisma.socialConnection.delete).not.toHaveBeenCalled();
  });

  it('apaga e audita a revogação quando o canal não está em uso', async () => {
    const { service, prisma } = build();

    await service.delete('user-1', 'c1');

    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    expect(prisma.socialConnection.delete).toHaveBeenCalledWith({ where: { id: 'c1' } });
  });

  it('conexão de outro usuário segue sendo 404, sem consultar o uso (não revela nada)', async () => {
    const { service, prisma } = build({ owned: false });

    await expect(service.delete('user-2', 'c1')).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.salesPostTarget.count).not.toHaveBeenCalled();
  });
});
