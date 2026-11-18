/**
 * Catálogo de planos na Stripe: um Product por tier (`sil_<tier>`) e um Price avulso por tier e ciclo, com
 * `lookup_key` `sil_<tier>_<monthly|yearly>` e as moedas em `currency_options`. O `lookup_key` é único na conta
 * da Stripe, então ele é a chave estável para achar o preço sem guardar ids no banco.
 *
 * O valor cobrado continua sendo o do banco (`PlanPrice`): o catálogo só entra no checkout quando o valor dele
 * para a moeda é idêntico ao calculado pelo servidor (ver `StripeProvider.resolveLineItem`).
 */
export function stripePriceLookupKey(tier: string, billingCycle: string): string | undefined {
  // FREE não é cobrado: não existe na Stripe.
  if (tier === 'FREE') return undefined;
  const cycle = billingCycle === 'YEARLY' ? 'yearly' : 'monthly';
  return `sil_${tier.toLowerCase()}_${cycle}`;
}
