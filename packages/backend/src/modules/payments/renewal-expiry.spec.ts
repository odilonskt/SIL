import { renewalExpiry } from './payments.service';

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
