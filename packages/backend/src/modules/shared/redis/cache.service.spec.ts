import { CacheService } from './cache.service';
import { RedisService } from './redis.service';

describe('CacheService', () => {
  let redis: { getJson: jest.Mock; setJson: jest.Mock; deleteKeys: jest.Mock };
  let cache: CacheService;

  beforeEach(() => {
    redis = { getJson: jest.fn(), setJson: jest.fn(), deleteKeys: jest.fn() };
    cache = new CacheService(redis as unknown as RedisService);
  });

  it('miss: chama o loader e grava com TTL', async () => {
    redis.getJson.mockResolvedValue(null);
    const loader = jest.fn().mockResolvedValue([{ id: 1 }]);

    await expect(cache.remember('k', 60, loader)).resolves.toEqual([{ id: 1 }]);

    expect(loader).toHaveBeenCalledTimes(1);
    expect(redis.setJson).toHaveBeenCalledWith('k', [{ id: 1 }], 60);
  });

  it('hit: devolve o cache sem chamar o loader', async () => {
    redis.getJson.mockResolvedValue([{ id: 2 }]);
    const loader = jest.fn();

    await expect(cache.remember('k', 60, loader)).resolves.toEqual([{ id: 2 }]);

    expect(loader).not.toHaveBeenCalled();
    expect(redis.setJson).not.toHaveBeenCalled();
  });

  it('lista vazia em cache é um hit válido', async () => {
    redis.getJson.mockResolvedValue([]);
    const loader = jest.fn();

    await expect(cache.remember('k', 60, loader)).resolves.toEqual([]);
    expect(loader).not.toHaveBeenCalled();
  });

  it('não cacheia null', async () => {
    redis.getJson.mockResolvedValue(null);

    await cache.remember('k', 60, () => Promise.resolve(null));

    expect(redis.setJson).not.toHaveBeenCalled();
  });

  it('invalidate remove as chaves', async () => {
    await cache.invalidate('a', 'b');
    expect(redis.deleteKeys).toHaveBeenCalledWith('a', 'b');
  });
});
