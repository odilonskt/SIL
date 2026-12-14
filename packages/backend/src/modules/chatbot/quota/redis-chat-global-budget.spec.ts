import type { ConfigService } from '@nestjs/config';
import type { RedisService } from '../../shared/redis/redis.service';
import { RedisChatGlobalBudget } from './redis-chat-global-budget';

const config = (values: Record<string, unknown>) =>
  ({ get: (k: string) => values[k] }) as unknown as ConfigService;

function build(env: Record<string, unknown>, get: jest.Mock = jest.fn()) {
  const evalFn = jest.fn().mockResolvedValue(1);
  const incrbyfloat = jest.fn().mockResolvedValue('0');
  const redis = { client: { get, eval: evalFn, incrbyfloat } } as unknown as RedisService;
  return { budget: new RedisChatGlobalBudget(redis, config(env)), get, evalFn, incrbyfloat };
}

describe('RedisChatGlobalBudget', () => {
  it('sem CHAT_GLOBAL_DAILY_COST_CENTS não lê o Redis nem soma', async () => {
    const { budget, get, evalFn } = build({});
    await budget.assertAvailable();
    await (await budget.reserve(5)).settle(5);
    expect(get).not.toHaveBeenCalled();
    expect(evalFn).not.toHaveBeenCalled();
  });

  it('abaixo do orçamento passa; ao atingi-lo, 429 CHAT_BUDGET_EXHAUSTED', async () => {
    const below = build({ CHAT_GLOBAL_DAILY_COST_CENTS: 100 }, jest.fn().mockResolvedValue('99.5'));
    await expect(below.budget.assertAvailable()).resolves.toBeUndefined();
    const hit = build({ CHAT_GLOBAL_DAILY_COST_CENTS: 100 }, jest.fn().mockResolvedValue('100'));
    await expect(hit.budget.assertAvailable()).rejects.toMatchObject({
      status: 429,
      response: { code: 'CHAT_BUDGET_EXHAUSTED' },
    });
  });

  it('chave ausente vale 0', async () => {
    const { budget } = build(
      { CHAT_GLOBAL_DAILY_COST_CENTS: 1 },
      jest.fn().mockResolvedValue(null),
    );
    await expect(budget.assertAvailable()).resolves.toBeUndefined();
  });

  it('Redis fora na leitura nega (503), nunca libera', async () => {
    const { budget } = build(
      { CHAT_GLOBAL_DAILY_COST_CENTS: 100 },
      jest.fn().mockRejectedValue(new Error('down')),
    );
    await expect(budget.assertAvailable()).rejects.toMatchObject({
      status: 503,
      response: { code: 'CHAT_QUOTA_UNAVAILABLE' },
    });
  });

  it('reserva atômica (Lua) com limite e TTL; acerta o custo real depois', async () => {
    const { budget, evalFn, incrbyfloat } = build({ CHAT_GLOBAL_DAILY_COST_CENTS: 100 });
    const reservation = await budget.reserve(2);
    const [, keys, key, cents, limit] = evalFn.mock.calls[0] as [
      string,
      number,
      string,
      string,
      string,
    ];
    expect(keys).toBe(1);
    expect(key).toMatch(/^chat:budget:\d{4}-/);
    expect([cents, limit]).toEqual(['2', '100']);
    await reservation.settle(0.5);
    expect(incrbyfloat).toHaveBeenCalledWith(key, -1.5);
    await reservation.settle(0.5);
    expect(incrbyfloat).toHaveBeenCalledTimes(1);
  });

  it('reserva que estouraria o orçamento: 429; Redis fora: 503 (nunca libera)', async () => {
    const full = build({ CHAT_GLOBAL_DAILY_COST_CENTS: 100 });
    full.evalFn.mockResolvedValue(0);
    await expect(full.budget.reserve(1)).rejects.toMatchObject({
      status: 429,
      response: { code: 'CHAT_BUDGET_EXHAUSTED' },
    });
    const down = build({ CHAT_GLOBAL_DAILY_COST_CENTS: 100 });
    down.evalFn.mockRejectedValue(new Error('down'));
    await expect(down.budget.reserve(1)).rejects.toMatchObject({ status: 503 });
  });

  it('falha ao acertar o custo real é engolida (a reserva projetada fica)', async () => {
    const { budget, incrbyfloat } = build({ CHAT_GLOBAL_DAILY_COST_CENTS: 100 });
    incrbyfloat.mockRejectedValue(new Error('down'));
    await expect((await budget.reserve(2)).settle(1)).resolves.toBeUndefined();
  });
});
