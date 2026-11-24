import { stripePriceLookupKey } from './stripe-catalog';

describe('stripePriceLookupKey', () => {
  it.each([
    ['STARTER', 'MONTHLY', 'sil_starter_monthly'],
    ['STARTER', 'YEARLY', 'sil_starter_yearly'],
    ['PRO', 'MONTHLY', 'sil_pro_monthly'],
    ['BUSINESS', 'YEARLY', 'sil_business_yearly'],
    ['ENTERPRISE', 'MONTHLY', 'sil_enterprise_monthly'],
  ])('%s %s -> %s', (tier, cycle, expected) => {
    expect(stripePriceLookupKey(tier, cycle)).toBe(expected);
  });

  it('FREE não existe na Stripe (não é cobrado)', () => {
    expect(stripePriceLookupKey('FREE', 'MONTHLY')).toBeUndefined();
  });
});
