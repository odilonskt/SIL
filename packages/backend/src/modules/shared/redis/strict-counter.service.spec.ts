import { StrictCounterService, StrictCounterUnavailableError } from './strict-counter.service';
import type { RedisService } from './redis.service';

function build(exec: jest.Mock) {
  const tx = { incr: jest.fn(), expire: jest.fn(), decr: jest.fn(), exec };
  tx.incr.mockReturnValue(tx);
  tx.expire.mockReturnValue(tx);
  tx.decr.mockReturnValue(tx);
  const redis = { client: { multi: jest.fn(() => tx) } } as unknown as RedisService;
  return { service: new StrictCounterService(redis), tx };
}

describe('StrictCounterService', () => {
  it('soma 1 em cada janela com TTL NX e devolve os valores', async () => {
    const { service, tx } = build(
      jest.fn().mockResolvedValue([
        [null, 3],
        [null, 1],
        [null, 7],
        [null, 1],
      ]),
    );
    await expect(
      service.incrementAll([
        { key: 'a', ttlSeconds: 60 },
        { key: 'b', ttlSeconds: 90 },
      ]),
    ).resolves.toEqual([3, 7]);
    expect(tx.expire).toHaveBeenCalledWith('a', 60, 'NX');
    expect(tx.expire).toHaveBeenCalledWith('b', 90, 'NX');
  });

  it.each([
    ['exec rejeita', jest.fn().mockRejectedValue(new Error('ECONNREFUSED'))],
    ['transação vazia', jest.fn().mockResolvedValue(null)],
    [
      'erro em um comando',
      jest.fn().mockResolvedValue([
        [new Error('x'), null],
        [null, 1],
      ]),
    ],
  ])('falha fechada quando %s', async (_name, exec) => {
    const { service } = build(exec);
    await expect(service.incrementAll([{ key: 'a', ttlSeconds: 60 }])).rejects.toBeInstanceOf(
      StrictCounterUnavailableError,
    );
  });

  it('estorno é melhor esforço: erro não propaga', async () => {
    const { service, tx } = build(jest.fn().mockRejectedValue(new Error('down')));
    await expect(service.decrementAll(['a', 'b'])).resolves.toBeUndefined();
    expect(tx.decr).toHaveBeenCalledTimes(2);
  });
});
