import { HealthService } from './health.service';

let redisUp = true;

const redisPing = jest.fn(async () => redisUp);

describe('HealthService', () => {
  let queryRaw: jest.Mock;
  let service: HealthService;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    redisPing.mockClear();
    redisUp = true;
    queryRaw = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
    service = new HealthService({ $queryRaw: queryRaw } as never, { ping: redisPing } as never);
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
    expect(redisPing).toHaveBeenCalledTimes(1);
    expect(first).toMatchObject({
      status: 'ok',
      services: { api: 'up', database: 'up', redis: 'up' },
    });
    expect(new Set([first, ...reports].map((r) => r.timestamp)).size).toBe(1);
  });

  it('20 chamadas concorrentes com cache vazio compartilham uma sondagem', async () => {
    const reports = await Promise.all(Array.from({ length: 20 }, () => service.check()));
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(redisPing).toHaveBeenCalledTimes(1);
    expect(new Set(reports).size).toBe(1);
  });

  it('passados 5 s uma nova sondagem roda', async () => {
    await service.check();
    jest.advanceTimersByTime(5001);
    await service.check();
    expect(queryRaw).toHaveBeenCalledTimes(2);
    expect(redisPing).toHaveBeenCalledTimes(2);
  });

  it('Redis caindo depois de 5 s vira degraded', async () => {
    expect((await service.check()).status).toBe('ok');
    redisUp = false;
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

  it('não instancia ioredis: usa só o ping do RedisService, 3 sondagens = 3 pings', async () => {
    await service.check();
    jest.advanceTimersByTime(5001);
    await service.check();
    jest.advanceTimersByTime(5001);
    await service.check();
    expect(redisPing).toHaveBeenCalledTimes(3);
    expect(
      jest.requireActual('fs').readFileSync(`${__dirname}/health.service.ts`, 'utf8'),
    ).not.toMatch(/new Redis\(|from 'ioredis'/);
  });

  it('ping que devolve falso (erro ou timeout) vira degraded sem rejeitar', async () => {
    redisUp = false;
    await expect(service.check()).resolves.toMatchObject({
      status: 'degraded',
      services: { redis: 'down' },
    });
  });
});
