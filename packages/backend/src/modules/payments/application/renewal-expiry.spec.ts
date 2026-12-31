import { renewalExpiry, renewalPeriod } from '../domain/payment-rules';

describe('renewalExpiry (#93)', () => {
  const now = new Date('2026-11-24T12:00:00Z');
  const monthly = { id: 'p1', billingCycle: 'MONTHLY' };
  const days = (d: Date) => Math.round((d.getTime() - now.getTime()) / 86_400_000);

  it('primeira assinatura conta a partir de agora', () => {
    expect(days(renewalExpiry(null, monthly, now))).toBe(30);
  });

  it('mesmo plano ainda vigente soma o ciclo ao vencimento atual', () => {
    const previous = { planId: 'p1', expiresAt: new Date('2026-12-04T12:00:00Z') }; // 10 dias restantes
    expect(days(renewalExpiry(previous, monthly, now))).toBe(40);
  });

  it('assinatura vencida conta a partir de agora', () => {
    const previous = { planId: 'p1', expiresAt: new Date('2026-11-20T12:00:00Z') };
    expect(days(renewalExpiry(previous, monthly, now))).toBe(30);
  });

  it('troca de plano não soma os dias do plano anterior', () => {
    const previous = { planId: 'p0', expiresAt: new Date('2026-12-04T12:00:00Z') };
    expect(days(renewalExpiry(previous, { id: 'p1', billingCycle: 'YEARLY' }, now))).toBe(365);
  });
});

describe('renewalPeriod (#101)', () => {
  const now = new Date('2026-11-24T12:00:00Z');
  const monthly = { id: 'p1', billingCycle: 'MONTHLY' };

  it('renovar com 10 dias restantes: o período novo começa no fim do anterior e termina 1 ciclo depois', () => {
    const previousEnd = new Date('2026-12-04T12:00:00Z');

    const { periodStart, expiresAt } = renewalPeriod(
      { planId: 'p1', expiresAt: previousEnd },
      monthly,
      now,
    );

    expect(periodStart).toEqual(previousEnd);
    expect(expiresAt).toEqual(new Date('2027-01-03T12:00:00Z')); // fimAnterior + 30 dias, não agora + 30
  });

  it.each([
    ['primeira assinatura', null],
    ['assinatura vencida', { planId: 'p1', expiresAt: new Date('2026-11-20T12:00:00Z') }],
    ['troca de plano', { planId: 'p0', expiresAt: new Date('2026-12-04T12:00:00Z') }],
  ])('%s: o período começa agora', (_nome, previous) => {
    const { periodStart, expiresAt } = renewalPeriod(previous, monthly, now);

    expect(periodStart).toEqual(now);
    expect(expiresAt).toEqual(new Date('2026-12-24T12:00:00Z'));
  });

  it('ciclo anual soma 365 dias', () => {
    const { periodStart, expiresAt } = renewalPeriod(
      null,
      { id: 'p1', billingCycle: 'YEARLY' },
      now,
    );

    expect((expiresAt.getTime() - periodStart.getTime()) / 86_400_000).toBe(365);
  });
});
