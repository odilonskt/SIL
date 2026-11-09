import { DataRetentionService } from './data-retention.service';

const DAY = 86_400_000;

describe('DataRetentionService', () => {
  const now = new Date('2026-11-04T12:00:00Z');
  let prisma: {
    productViewLog: { updateMany: jest.Mock; deleteMany: jest.Mock };
    affiliateLinkClick: { updateMany: jest.Mock; deleteMany: jest.Mock };
    statusSubscriber: { deleteMany: jest.Mock };
    session: { deleteMany: jest.Mock };
  };
  let service: DataRetentionService;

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
    };
    service = new DataRetentionService(prisma as never, { get: () => 90 } as never);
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
    expect(result).toEqual({ views: 3, clicks: 2, pendingSubscribers: 1, expiredSessions: 4 });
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
});
