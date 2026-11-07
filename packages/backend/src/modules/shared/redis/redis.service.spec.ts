import { RedisService } from './redis.service';

const clients: Array<{ set: jest.Mock; ping: jest.Mock; quit: jest.Mock; on: jest.Mock }> = [];
const ctor = jest.fn();

jest.mock('ioredis', () => ({
  __esModule: true,
  default: function (url: string, opts: unknown) {
    ctor(url, opts);
    const client = {
      set: jest.fn(),
      ping: jest.fn(),
      quit: jest.fn().mockResolvedValue('OK'),
      on: jest.fn(),
    };
    clients.push(client);
    return client;
  },
}));

describe('RedisService', () => {
  let service: RedisService;

  beforeEach(() => {
    clients.length = 0;
    ctor.mockClear();
    service = new RedisService({ get: () => 'redis://r:6379' } as never);
  });

  it('claimOnce devolve true e depois false usando SET key 1 EX ttl NX', async () => {
    clients[0].set.mockResolvedValueOnce('OK').mockResolvedValueOnce(null);

    await expect(service.claimOnce('k', 600)).resolves.toBe(true);
    await expect(service.claimOnce('k', 600)).resolves.toBe(false);
    expect(clients[0].set).toHaveBeenCalledWith('k', '1', 'EX', 600, 'NX');
  });

  it('erro do Redis devolve true sem lançar (falha aberta)', async () => {
    clients[0].set.mockRejectedValue(new Error('down'));
    await expect(service.claimOnce('k', 60)).resolves.toBe(true);
  });

  it('usa uma conexão sem fila offline e encerra no destroy', async () => {
    expect(ctor).toHaveBeenCalledWith(
      'redis://r:6379',
      expect.objectContaining({ enableOfflineQueue: false, maxRetriesPerRequest: 1 }),
    );
    await service.onModuleDestroy();
    expect(clients[0].quit).toHaveBeenCalled();
  });

  describe('ping', () => {
    it('true quando o Redis responde PONG', async () => {
      clients[0].ping.mockResolvedValue('PONG');
      await expect(service.ping()).resolves.toBe(true);
    });

    it('false (sem lançar) quando o Redis dá erro', async () => {
      clients[0].ping.mockRejectedValue(new Error('down'));
      await expect(service.ping()).resolves.toBe(false);
    });

    it('false quando o Redis não responde dentro do tempo', async () => {
      jest.useFakeTimers();
      try {
        clients[0].ping.mockReturnValue(new Promise(() => undefined));
        const result = service.ping(1500);
        await jest.advanceTimersByTimeAsync(1500);
        await expect(result).resolves.toBe(false);
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
