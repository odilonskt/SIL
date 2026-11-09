import { RedisService } from './redis.service';

const clients: Array<{
  set: jest.Mock;
  get: jest.Mock;
  multi: jest.Mock;
  ping: jest.Mock;
  quit: jest.Mock;
  on: jest.Mock;
  del: jest.Mock;
}> = [];
const ctor = jest.fn();

jest.mock('ioredis', () => ({
  __esModule: true,
  default: function (url: string, opts: unknown) {
    ctor(url, opts);
    const client = {
      set: jest.fn(),
      get: jest.fn(),
      multi: jest.fn(),
      ping: jest.fn(),
      quit: jest.fn().mockResolvedValue('OK'),
      on: jest.fn(),
      del: jest.fn(),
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

  it('release apaga a chave e não lança se o Redis cair (falha aberta)', async () => {
    clients[0].del.mockResolvedValueOnce(1);
    await expect(service.release('k')).resolves.toBeUndefined();
    expect(clients[0].del).toHaveBeenCalledWith('k');

    clients[0].del.mockRejectedValue(new Error('down'));
    await expect(service.release('k')).resolves.toBeUndefined();
  });

  it('usa uma conexão sem fila offline e encerra no destroy', async () => {
    expect(ctor).toHaveBeenCalledWith(
      'redis://r:6379',
      expect.objectContaining({ enableOfflineQueue: false, maxRetriesPerRequest: 1 }),
    );
    await service.onModuleDestroy();
    expect(clients[0].quit).toHaveBeenCalled();
  });

  describe('contadores com janela fixa (#80)', () => {
    function mockMulti(exec: jest.Mock) {
      const chain = { incr: jest.fn(), expire: jest.fn(), exec };
      chain.incr.mockReturnValue(chain);
      chain.expire.mockReturnValue(chain);
      clients[0].multi.mockReturnValue(chain);
      return chain;
    }

    it('incrementCounter faz INCR e EXPIRE ... NX na mesma transação e devolve o valor', async () => {
      const chain = mockMulti(
        jest.fn().mockResolvedValue([
          [null, 3],
          [null, 0],
        ]),
      );

      await expect(service.incrementCounter('k', 900)).resolves.toBe(3);

      expect(chain.incr).toHaveBeenCalledWith('k');
      expect(chain.expire).toHaveBeenCalledWith('k', 900, 'NX');
    });

    it('incrementCounter falha aberta (0) se o Redis cair ou o INCR vier com erro', async () => {
      mockMulti(jest.fn().mockRejectedValue(new Error('down')));
      await expect(service.incrementCounter('k', 900)).resolves.toBe(0);

      mockMulti(jest.fn().mockResolvedValue([[new Error('wrongtype'), null]]));
      await expect(service.incrementCounter('k', 900)).resolves.toBe(0);

      mockMulti(jest.fn().mockResolvedValue(null));
      await expect(service.incrementCounter('k', 900)).resolves.toBe(0);
    });

    it('getCounter devolve 0 sem chave ou com erro, e o valor numérico quando existe', async () => {
      clients[0].get.mockResolvedValueOnce(null).mockResolvedValueOnce('7');
      await expect(service.getCounter('k')).resolves.toBe(0);
      await expect(service.getCounter('k')).resolves.toBe(7);

      clients[0].get.mockRejectedValue(new Error('down'));
      await expect(service.getCounter('k')).resolves.toBe(0);
    });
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
