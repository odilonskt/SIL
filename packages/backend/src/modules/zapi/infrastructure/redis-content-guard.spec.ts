import { DEFAULT_CONTENT_POLICY as policy } from '../domain/content-policy';
import { RedisContentGuard } from './redis-content-guard';

const now = new Date('2026-11-27T15:00:00Z');
const FP = 'a'.repeat(64);

function guardWith(opts: { exists?: number; entries?: string[]; fail?: boolean } = {}) {
  const chain = {
    set: jest.fn().mockReturnThis(),
    zadd: jest.fn().mockReturnThis(),
    expire: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([]),
  };
  const client = {
    zremrangebyscore: opts.fail
      ? jest.fn().mockRejectedValue(new Error('ECONNREFUSED'))
      : jest.fn().mockResolvedValue(0),
    exists: jest.fn().mockResolvedValue(opts.exists ?? 0),
    zrange: jest.fn().mockResolvedValue(opts.entries ?? []),
    multi: jest.fn().mockReturnValue(chain),
  };
  return { guard: new RedisContentGuard({ client } as never), client, chain };
}

describe('RedisContentGuard', () => {
  it('já enviado a este grupo: duplicata', async () => {
    const { guard } = guardWith({ exists: 1 });
    expect(await guard.check('CH', 'g1', FP, policy, now)).toMatchObject({
      reason: 'DUPLICATE_GROUP',
    });
  });

  it('3 outros grupos na janela: limite de espalhamento; o próprio grupo não conta', async () => {
    const t = (m: number) => String(now.getTime() - m * 60_000);
    const { guard } = guardWith({ entries: ['g2', t(30), 'g3', t(20), 'g4', t(10), 'g1', t(5)] });
    expect(await guard.check('CH', 'g1', FP, policy, now)).toMatchObject({
      reason: 'SPREAD_LIMIT',
      waitMs: 30 * 60_000,
    });
  });

  it('Redis fora do ar: o erro propaga (quem chama falha fechado)', async () => {
    const { guard } = guardWith({ fail: true });
    await expect(guard.check('CH', 'g1', FP, policy, now)).rejects.toThrow('ECONNREFUSED');
  });

  it('record grava só o hash, com TTL das janelas', async () => {
    const { guard, chain } = guardWith();
    await guard.record('CH', 'g1', FP, policy, now);
    expect(chain.set).toHaveBeenCalledWith(`zapi:c:CH:dup:g1:${FP}`, '1', 'EX', 24 * 3600);
    expect(chain.zadd).toHaveBeenCalledWith(`zapi:c:CH:spread:${FP}`, now.getTime(), 'g1');
    expect(chain.expire).toHaveBeenCalledWith(`zapi:c:CH:spread:${FP}`, 3600);
  });
});
