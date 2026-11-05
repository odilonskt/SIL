import { HealthService } from './health.service';

const redisInstances: Array<{ connect: jest.Mock; ping: jest.Mock; disconnect: jest.Mock }> = [];
let redisFails = false;

jest.mock('ioredis', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => {
    const client = {
      connect: jest.fn(async () => {
        if (redisFails) throw new Error('down');
      }),
      ping: jest.fn().mockResolvedValue('PONG'),
      disconnect: jest.fn(),
    };
    redisInstances.push(client);
    return client;
  }),
}));

describe('HealthService', () => {
  let queryRaw: jest.Mock;
  let service: HealthService;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    redisInstances.length = 0;
    redisFails = false;
    queryRaw = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
    service = new HealthService(
      { $queryRaw: queryRaw } as never,
      { get: () => undefined } as never,
    );
  });

  afterEach(() => jest.useRealTimers());

  it('100 chamadas em 1 s fazem 1 sondagem e devolvem o mesmo timestamp', async () => {
    const first = await service.check();
    const reports = [];
    for (let i = 0; i < 99; i++) {
      jest.advanceTimersByTime(10);
      reports.push(await service.check());
    }
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(redisInstances).toHaveLength(1);
    expect(first).toMatchObject({
      status: 'ok',
      services: { api: 'up', database: 'up', redis: 'up' },
    });
    expect(new Set([first, ...reports].map((r) => r.timestamp)).size).toBe(1);
  });

  it('20 chamadas concorrentes com cache vazio compartilham uma sondagem', async () => {
    const reports = await Promise.all(Array.from({ length: 20 }, () => service.check()));
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(redisInstances).toHaveLength(1);
    expect(new Set(reports).size).toBe(1);
  });

  it('passados 5 s uma nova sondagem roda', async () => {
    await service.check();
    jest.advanceTimersByTime(5001);
    await service.check();
    expect(queryRaw).toHaveBeenCalledTimes(2);
    expect(redisInstances).toHaveLength(2);
  });

  it('Redis caindo depois de 5 s vira degraded', async () => {
    expect((await service.check()).status).toBe('ok');
    redisFails = true;
    jest.advanceTimersByTime(5001);
    const report = await service.check();
    expect(report.status).toBe('degraded');
    expect(report.services.redis).toBe('down');
  });

  it('falha do banco vira degraded', async () => {
    queryRaw.mockRejectedValue(new Error('x'));
    expect(await service.check()).toMatchObject({
      status: 'degraded',
      services: { database: 'down' },
    });
  });
});
