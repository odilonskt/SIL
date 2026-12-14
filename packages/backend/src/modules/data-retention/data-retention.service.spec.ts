import { DataRetentionService } from './data-retention.service';

const DAY = 86_400_000;

describe('DataRetentionService', () => {
  const now = new Date('2026-11-04T12:00:00Z');
  let prisma: {
    productViewLog: { updateMany: jest.Mock; deleteMany: jest.Mock };
    affiliateLinkClick: { updateMany: jest.Mock; deleteMany: jest.Mock };
    statusSubscriber: { deleteMany: jest.Mock };
    session: { deleteMany: jest.Mock };
    chatConversation: { findMany: jest.Mock; deleteMany: jest.Mock };
  };
  let service: DataRetentionService;
  const newService = (chatDays?: number) =>
    new DataRetentionService(
      prisma as never,
      {
        get: (key: string) => (key === 'CHAT_RETENTION_DAYS' ? chatDays : 90),
      } as never,
    );

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now);
    prisma = {
      productViewLog: {
        updateMany: jest.fn().mockResolvedValue({ count: 3 }),
        deleteMany: jest.fn(),
      },
      affiliateLinkClick: {
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
        deleteMany: jest.fn(),
      },
      statusSubscriber: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      session: { deleteMany: jest.fn().mockResolvedValue({ count: 4 }) },
      chatConversation: {
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    service = newService(90);
  });

  afterEach(() => jest.useRealTimers());

  it('anula ip/userAgent só de registros anteriores ao corte, sem apagar linhas', async () => {
    const cutoff = new Date(now.getTime() - 90 * DAY);
    const result = await service.run();

    for (const table of [prisma.productViewLog, prisma.affiliateLinkClick]) {
      expect(table.updateMany).toHaveBeenCalledWith({
        where: {
          createdAt: { lt: cutoff },
          OR: [{ ip: { not: null } }, { userAgent: { not: null } }],
        },
        data: { ip: null, userAgent: null },
      });
      expect(table.deleteMany).not.toHaveBeenCalled();
    }
    expect(result).toEqual({
      views: 3,
      clicks: 2,
      pendingSubscribers: 1,
      expiredSessions: 4,
      chatConversations: 0,
    });
  });

  it('segunda execução altera 0 (o filtro exclui o que já foi anulado)', async () => {
    prisma.productViewLog.updateMany.mockResolvedValue({ count: 0 });
    prisma.affiliateLinkClick.updateMany.mockResolvedValue({ count: 0 });
    prisma.statusSubscriber.deleteMany.mockResolvedValue({ count: 0 });
    prisma.session.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.run()).resolves.toEqual({
      views: 0,
      clicks: 0,
      pendingSubscribers: 0,
      expiredSessions: 0,
      chatConversations: 0,
    });
  });

  it('apaga só StatusSubscriber não confirmado com mais de 7 dias', async () => {
    await service.run();
    expect(prisma.statusSubscriber.deleteMany).toHaveBeenCalledWith({
      where: { confirmedAt: null, createdAt: { lt: new Date(now.getTime() - 7 * DAY) } },
    });
  });

  it('apaga só Session com expiresAt no passado (sessões válidas ficam)', async () => {
    await service.run();
    expect(prisma.session.deleteMany).toHaveBeenCalledTimes(1);
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { expiresAt: { lt: now } } });
  });

  it('falha do banco ao apagar sessões propaga (BullMQ retenta)', async () => {
    prisma.session.deleteMany.mockRejectedValue(new Error('db down'));
    await expect(service.run()).rejects.toThrow('db down');
  });

  describe('conversas do chat (BR-CHAT-012)', () => {
    const ids = (n: number, from = 0) =>
      Array.from({ length: n }, (_, i) => ({ id: `c${from + i}` }));

    it('apaga só conversas com lastMessageAt antes do corte (cascata leva as mensagens)', async () => {
      const cutoff = new Date(now.getTime() - 30 * DAY);
      service = newService(30);
      prisma.chatConversation.findMany.mockResolvedValueOnce(ids(2));
      prisma.chatConversation.deleteMany.mockResolvedValueOnce({ count: 2 });

      const result = await service.run();

      expect(prisma.chatConversation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { lastMessageAt: { lt: cutoff } }, select: { id: true } }),
      );
      expect(prisma.chatConversation.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['c0', 'c1'] }, lastMessageAt: { lt: cutoff } },
      });
      expect(result.chatConversations).toBe(2);
    });

    it('sem a env usa 90 dias', async () => {
      service = newService(undefined);
      await service.run();
      expect(prisma.chatConversation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { lastMessageAt: { lt: new Date(now.getTime() - 90 * DAY) } },
        }),
      );
    });

    it('processa em lotes de 500 até esvaziar e soma as contagens', async () => {
      prisma.chatConversation.findMany
        .mockResolvedValueOnce(ids(500))
        .mockResolvedValueOnce(ids(3, 500));
      prisma.chatConversation.deleteMany
        .mockResolvedValueOnce({ count: 500 })
        .mockResolvedValueOnce({ count: 3 });

      const result = await service.run();

      expect(prisma.chatConversation.findMany).toHaveBeenCalledTimes(2);
      expect(prisma.chatConversation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 500 }),
      );
      expect(result.chatConversations).toBe(503);
    });

    it('nada vencido: não chama deleteMany', async () => {
      await service.run();
      expect(prisma.chatConversation.deleteMany).not.toHaveBeenCalled();
    });

    it('limita o número de lotes por execução (a próxima execução continua)', async () => {
      prisma.chatConversation.findMany.mockResolvedValue(ids(500));
      prisma.chatConversation.deleteMany.mockResolvedValue({ count: 500 });
      const result = await service.run();
      expect(prisma.chatConversation.findMany).toHaveBeenCalledTimes(200);
      expect(result.chatConversations).toBe(100_000);
    });

    it('falha do banco ao apagar conversas propaga (BullMQ retenta)', async () => {
      prisma.chatConversation.findMany.mockResolvedValueOnce(ids(1));
      prisma.chatConversation.deleteMany.mockRejectedValueOnce(new Error('db down'));
      await expect(service.run()).rejects.toThrow('db down');
    });
  });
});
