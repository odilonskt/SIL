import type { RedisService } from '../shared/redis/redis.service';
import {
  CHAT_RUN_LOCK_COMMAND_TIMEOUT_MS,
  CHAT_RUN_LOCK_LEASE_MS,
  ChatRunLockService,
} from './chat-run-lock.service';

function build(set: jest.Mock, evalFn: jest.Mock = jest.fn().mockResolvedValue(1)) {
  const redis = { client: { set, eval: evalFn } } as unknown as RedisService;
  return { service: new ChatRunLockService(redis), set, evalFn };
}

describe('ChatRunLockService', () => {
  afterEach(() => jest.useRealTimers());

  it('pega a trava com SET NX PX e lease curta (renovada em segundo plano)', async () => {
    const { service, set } = build(jest.fn().mockResolvedValue('OK'));
    await service.acquire('u1', 'c1');
    const [key, , mode, ttl, nx] = set.mock.calls[0] as [string, string, string, number, string];
    expect(key).toBe('chat:run:u1:c1');
    expect([mode, nx]).toEqual(['PX', 'NX']);
    expect(ttl).toBe(CHAT_RUN_LOCK_LEASE_MS);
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

  it('renova a lease só enquanto a execução vive e para ao soltar', async () => {
    jest.useFakeTimers();
    const { service, evalFn } = build(jest.fn().mockResolvedValue('OK'));
    const lock = await service.acquire('u1', 'c1');
    await jest.advanceTimersByTimeAsync(CHAT_RUN_LOCK_LEASE_MS);
    const renews = evalFn.mock.calls.filter((c) => String(c[0]).includes('pexpire')).length;
    expect(renews).toBeGreaterThanOrEqual(2);
    await lock.release();
    const callsAfterRelease = evalFn.mock.calls.length;
    await jest.advanceTimersByTimeAsync(CHAT_RUN_LOCK_LEASE_MS * 2);
    expect(evalFn).toHaveBeenCalledTimes(callsAfterRelease);
  });

  it('release não espera um Redis mudo além do prazo do comando', async () => {
    jest.useFakeTimers();
    const { service } = build(
      jest.fn().mockResolvedValue('OK'),
      jest.fn(() => new Promise(() => undefined)),
    );
    const lock = await service.acquire('u1', 'c1');
    const done = jest.fn();
    const pending = lock.release().then(done);
    await jest.advanceTimersByTimeAsync(CHAT_RUN_LOCK_COMMAND_TIMEOUT_MS + 1);
    await pending;
    expect(done).toHaveBeenCalled();
  });

  it('acquire com Redis mudo nega com 503 no prazo', async () => {
    jest.useFakeTimers();
    const { service } = build(jest.fn(() => new Promise(() => undefined)));
    const result = expect(service.acquire('u1', 'c1')).rejects.toMatchObject({ status: 503 });
    await jest.advanceTimersByTimeAsync(CHAT_RUN_LOCK_COMMAND_TIMEOUT_MS + 1);
    await result;
  });
});
