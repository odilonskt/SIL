import { DEFAULT_SEND_POLICY } from '../domain/send-policy';
import { RedisSendThrottle } from './redis-send-throttle';

const input = { userId: 'u1', instanceId: 'INST0001', planDailyLimit: 40 };
const now = new Date('2026-11-18T15:00:00Z'); // 12h em Brasília

function throttleWith(evalResult: unknown, firstSend: string | null = null) {
  const client = {
    eval: jest
      .fn()
      .mockImplementation(() =>
        evalResult instanceof Error ? Promise.reject(evalResult) : Promise.resolve(evalResult),
      ),
    set: jest.fn().mockResolvedValue('OK'),
    get: jest.fn().mockResolvedValue(firstSend),
  };
  return { throttle: new RedisSendThrottle({ client } as never), client };
}

describe('RedisSendThrottle', () => {
  it('código 0: reservado, com a espera devolvida', async () => {
    const { throttle } = throttleWith([0, 4500]);
    expect(await throttle.reserve(input, DEFAULT_SEND_POLICY, now)).toEqual({
      allowed: true,
      waitMs: 4500,
    });
  });

  it.each([
    [1, 'PLAN_DAILY_LIMIT'],
    [2, 'WARMUP_DAILY_LIMIT'],
    [3, 'HOURLY_LIMIT'],
    [4, 'TOO_SOON'],
  ])('código %i vira %s', async (code, reason) => {
    const { throttle } = throttleWith([code, 0]);
    expect(await throttle.reserve(input, DEFAULT_SEND_POLICY, now)).toEqual({
      allowed: false,
      reason,
    });
  });

  it('Redis fora do ar: falha fechado (não envia)', async () => {
    const { throttle } = throttleWith(new Error('ECONNREFUSED'));
    expect(await throttle.reserve(input, DEFAULT_SEND_POLICY, now)).toEqual({
      allowed: false,
      reason: 'GUARD_UNAVAILABLE',
    });
  });

  it('número novo passa o teto de aquecimento (10) à guarda; antigo, o do plano', async () => {
    const fresh = throttleWith([0, 0], null);
    await fresh.throttle.reserve(input, DEFAULT_SEND_POLICY, now);
    expect(fresh.client.eval.mock.calls[0][7]).toBe(10); // ARGV[2] = teto da instância

    const old = throttleWith([0, 0], String(now.getTime() - 10 * 86_400_000));
    await old.throttle.reserve(input, DEFAULT_SEND_POLICY, now);
    expect(old.client.eval.mock.calls[0][7]).toBe(40);
  });

  it('chaves por usuário e por instância usam o dia de Brasília', async () => {
    const late = new Date('2026-11-19T02:30:00Z'); // 23h30 de 18/11 em Brasília
    const { throttle, client } = throttleWith([0, 0]);
    await throttle.reserve(input, DEFAULT_SEND_POLICY, late);
    const keys = client.eval.mock.calls[0].slice(2, 6);
    expect(keys[0]).toBe('zapi:u:u1:day:2026-11-18');
    expect(keys[2]).toBe('zapi:i:INST0001:hour:2026-11-18T23');
  });
});
