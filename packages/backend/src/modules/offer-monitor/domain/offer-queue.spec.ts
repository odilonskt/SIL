import { pickNext, planQueue, willOverflow } from './offer-queue';

const now = new Date('2026-11-18T12:00:00Z');
const offer = (id: string, createdMinAgo: number, ttlMinLeft: number) => ({
  id,
  createdAt: new Date(now.getTime() - createdMinAgo * 60_000),
  expiresAt: new Date(now.getTime() + ttlMinLeft * 60_000),
});

describe('planQueue', () => {
  it('vence quem passou da validade (inclusive no instante exato)', () => {
    const plan = planQueue([offer('a', 200, -1), offer('b', 10, 0), offer('c', 5, 60)], now, 20);
    expect(plan.expire.sort()).toEqual(['a', 'b']);
    expect(plan.keep.map((o) => o.id)).toEqual(['c']);
  });

  it('acima do teto descarta as mais antigas e mantém as mais novas', () => {
    const queued = [offer('old', 50, 60), offer('mid', 30, 60), offer('new', 5, 60)];
    const plan = planQueue(queued, now, 2);
    expect(plan.drop).toEqual(['old']);
    expect(plan.keep.map((o) => o.id)).toEqual(['mid', 'new']);
  });

  it('50 ofertas de uma vez com teto 20: 30 caem e 20 ficam', () => {
    const queued = Array.from({ length: 50 }, (_, i) => offer(`o${i}`, 100 - i, 60));
    const plan = planQueue(queued, now, 20);
    expect(plan.drop).toHaveLength(30);
    expect(plan.keep).toHaveLength(20);
    expect(plan.drop).not.toContain('o49');
  });

  it('ordena por idade mesmo se a entrada vier embaralhada', () => {
    const plan = planQueue([offer('b', 5, 60), offer('a', 50, 60)], now, 20);
    expect(plan.keep.map((o) => o.id)).toEqual(['a', 'b']);
  });

  it('fila vazia não faz nada', () => {
    expect(planQueue([], now, 20)).toEqual({ expire: [], drop: [], keep: [] });
  });
});

describe('pickNext e willOverflow', () => {
  it('a próxima é a mais antiga ainda válida; sem nada, null', () => {
    const { keep } = planQueue([offer('b', 5, 60), offer('a', 50, 60)], now, 20);
    expect(pickNext(keep)?.id).toBe('a');
    expect(pickNext([])).toBeNull();
  });

  it('transborda quando já está no teto', () => {
    expect(willOverflow(19, 20)).toBe(false);
    expect(willOverflow(20, 20)).toBe(true);
  });
});
