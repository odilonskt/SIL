import { HttpException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import {
  StrictCounterUnavailableError,
  type StrictCounterService,
} from '../../shared/redis/strict-counter.service';
import {
  CHAT_USER_MAX_PER_DAY_CEILING,
  CHAT_USER_MAX_PER_MINUTE_CEILING,
} from '../contract/chat-limits';
import { ChatUserQuotaService } from './chat-user-quota.service';

const config = (values: Record<string, unknown> = {}) =>
  ({ get: (k: string) => values[k] }) as unknown as ConfigService;

function build(incrementAll: jest.Mock, env: Record<string, unknown> = {}) {
  const counter = { incrementAll, decrementAll: jest.fn() };
  const service = new ChatUserQuotaService(counter as unknown as StrictCounterService, config(env));
  return { service, counter };
}

async function statusOf(promise: Promise<unknown>): Promise<{ status: number; code: string }> {
  try {
    await promise;
  } catch (error) {
    const e = error as HttpException;
    return { status: e.getStatus(), code: (e.getResponse() as { code: string }).code };
  }
  throw new Error('não lançou');
}

describe('ChatUserQuotaService', () => {
  it('cobra minuto e dia e deixa passar dentro do teto', async () => {
    const { service, counter } = build(jest.fn().mockResolvedValue([1, 1]));
    await service.charge('u1');
    const windows = counter.incrementAll.mock.calls[0][0] as Array<{ key: string }>;
    expect(windows[0].key).toMatch(/^chat:quota:min:u1:\d+$/);
    expect(windows[1].key).toMatch(/^chat:quota:day:u1:\d{4}-\d{2}-\d{2}$/);
    expect(counter.decrementAll).not.toHaveBeenCalled();
  });

  it('estoura o minuto: 429 CHAT_QUOTA_EXCEEDED e a tentativa recusada não conta', async () => {
    const { service, counter } = build(
      jest.fn().mockResolvedValue([CHAT_USER_MAX_PER_MINUTE_CEILING + 1, 5]),
    );
    expect(await statusOf(service.charge('u1'))).toEqual({
      status: 429,
      code: 'CHAT_QUOTA_EXCEEDED',
    });
    expect(counter.decrementAll).toHaveBeenCalledTimes(1);
  });

  it('estoura o dia: 429', async () => {
    const { service } = build(jest.fn().mockResolvedValue([1, CHAT_USER_MAX_PER_DAY_CEILING + 1]));
    expect((await statusOf(service.charge('u1'))).status).toBe(429);
  });

  it('a env só baixa o teto', async () => {
    const low = build(jest.fn().mockResolvedValue([3, 1]), { CHAT_USER_MAX_PER_MINUTE: 2 });
    expect((await statusOf(low.service.charge('u1'))).status).toBe(429);
    const high = build(jest.fn().mockResolvedValue([CHAT_USER_MAX_PER_MINUTE_CEILING + 1, 1]), {
      CHAT_USER_MAX_PER_MINUTE: 999,
    });
    expect((await statusOf(high.service.charge('u1'))).status).toBe(429);
    const ok = build(jest.fn().mockResolvedValue([CHAT_USER_MAX_PER_MINUTE_CEILING, 1]), {
      CHAT_USER_MAX_PER_MINUTE: 999,
    });
    await expect(ok.service.charge('u1')).resolves.toBeDefined();
  });

  it('Redis fora nega com 503 CHAT_QUOTA_UNAVAILABLE (nunca libera)', async () => {
    const { service } = build(jest.fn().mockRejectedValue(new StrictCounterUnavailableError()));
    expect(await statusOf(service.charge('u1'))).toEqual({
      status: 503,
      code: 'CHAT_QUOTA_UNAVAILABLE',
    });
  });

  it('estorno devolve as duas janelas uma única vez', async () => {
    const { service, counter } = build(jest.fn().mockResolvedValue([1, 1]));
    const ticket = await service.charge('u1');
    await ticket.refund();
    await ticket.refund();
    expect(counter.decrementAll).toHaveBeenCalledTimes(1);
    expect(counter.decrementAll.mock.calls[0][0]).toHaveLength(2);
  });
});
