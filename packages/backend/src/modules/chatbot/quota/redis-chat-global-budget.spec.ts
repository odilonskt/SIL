import type { ConfigService } from '@nestjs/config';
import type { RedisService } from '../../shared/redis/redis.service';
import { RedisChatGlobalBudget } from './redis-chat-global-budget';

const config = (values: Record<string, unknown>) =>
  ({ get: (k: string) => values[k] }) as unknown as ConfigService;

function build(env: Record<string, unknown>, get: jest.Mock = jest.fn()) {
  const tx = { incrbyfloat: jest.fn(), expire: jest.fn(), exec: jest.fn().mockResolvedValue([]) };
  tx.incrbyfloat.mockReturnValue(tx);
  tx.expire.mockReturnValue(tx);
  const redis = { client: { get, multi: jest.fn(() => tx) } } as unknown as RedisService;
  return { budget: new RedisChatGlobalBudget(redis, config(env)), get, tx };
}

describe('RedisChatGlobalBudget', () => {
  it('sem CHAT_GLOBAL_DAILY_COST_CENTS não lê o Redis nem soma', async () => {
    const { budget, get, tx } = build({});
    await budget.assertAvailable();
    await budget.addSpend(5);
    expect(get).not.toHaveBeenCalled();
    expect(tx.exec).not.toHaveBeenCalled();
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

  it('soma o gasto com TTL e engole falha na escrita', async () => {
    const { budget, tx } = build({ CHAT_GLOBAL_DAILY_COST_CENTS: 100 });
    await budget.addSpend(0.25);
    expect(tx.incrbyfloat).toHaveBeenCalledWith(expect.stringMatching(/^chat:budget:\d{4}-/), 0.25);
    expect(tx.expire).toHaveBeenCalled();
    tx.exec.mockRejectedValue(new Error('down'));
    await expect(budget.addSpend(1)).resolves.toBeUndefined();
  });
});
