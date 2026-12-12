import type { RedisService } from '../shared/redis/redis.service';
import { CHAT_RUN_TIMEOUT_MS_CEILING } from './contract/chat-limits';
import { ChatRunLockService } from './chat-run-lock.service';

function build(set: jest.Mock, evalFn: jest.Mock = jest.fn().mockResolvedValue(1)) {
  const redis = { client: { set, eval: evalFn } } as unknown as RedisService;
  return { service: new ChatRunLockService(redis), set, evalFn };
}

describe('ChatRunLockService', () => {
  it('pega a trava com SET NX PX e TTL acima do teto da execução', async () => {
    const { service, set } = build(jest.fn().mockResolvedValue('OK'));
    await service.acquire('u1', 'c1');
    const [key, , mode, ttl, nx] = set.mock.calls[0] as [string, string, string, number, string];
    expect(key).toBe('chat:run:u1:c1');
    expect([mode, nx]).toEqual(['PX', 'NX']);
    expect(ttl).toBeGreaterThan(CHAT_RUN_TIMEOUT_MS_CEILING);
  });

  it('trava ativa: 409 CHAT_RUN_IN_PROGRESS', async () => {
    const { service } = build(jest.fn().mockResolvedValue(null));
    await expect(service.acquire('u1', 'c1')).rejects.toMatchObject({
      status: 409,
      response: { code: 'CHAT_RUN_IN_PROGRESS' },
    });
  });

  it('Redis fora nega com 503', async () => {
    const { service } = build(jest.fn().mockRejectedValue(new Error('down')));
    await expect(service.acquire('u1', 'c1')).rejects.toMatchObject({ status: 503 });
  });

  it('libera só com o token do dono e uma única vez; falha ao liberar não propaga', async () => {
    const { service, set, evalFn } = build(jest.fn().mockResolvedValue('OK'));
    const lock = await service.acquire('u1', 'c1');
    await lock.release();
    await lock.release();
    expect(evalFn).toHaveBeenCalledTimes(1);
    expect(evalFn.mock.calls[0][3]).toBe(set.mock.calls[0][1]);
    const failing = build(
      jest.fn().mockResolvedValue('OK'),
      jest.fn().mockRejectedValue(new Error('x')),
    );
    await expect((await failing.service.acquire('u1', 'c2')).release()).resolves.toBeUndefined();
  });
});
