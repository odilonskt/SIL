// Moedas sem casas decimais e com 3 casas, segundo a Stripe (https://docs.stripe.com/currencies). Lista fixa em
// vez de `Intl`: o valor financeiro não pode depender da versão do ICU do host. As moedas "especiais" da Stripe
// (ISK, HUF, TWD, UGX: 2 casas na API, mas cobradas sem fração) ficam com 2 casas, como na API.
const ZERO_DECIMAL = new Set([
  'bif',
  'clp',
  'djf',
  'gnf',
  'jpy',
  'kmf',
  'krw',
  'mga',
  'pyg',
  'rwf',
  'vnd',
  'vuv',
  'xaf',
  'xof',
  'xpf',
]);
const THREE_DECIMAL = new Set(['bhd', 'iqd', 'jod', 'kwd', 'lyd', 'omr', 'tnd']);

/** Casas decimais da moeda (ISO 4217, qualquer caixa): 0, 2 ou 3. */
export function currencyExponent(currency: string): 0 | 2 | 3 {
  const code = currency.toLowerCase();
  if (ZERO_DECIMAL.has(code)) {
    return 0;
  }
  return THREE_DECIMAL.has(code) ? 3 : 2;
}

/** Menor unidade (inteiro) -> valor "de face" para `Payment.amount` (nunca divide por 100 às cegas). */
export function minorToMajor(amountInMinor: number, currency: string): number {
  return amountInMinor / 10 ** currencyExponent(currency);
}

/** Valor "de face" -> menor unidade inteira (Mercado Pago, sempre BRL, entrega decimais). */
export function majorToMinor(amount: number, currency: string): number {
  return Math.round(amount * 10 ** currencyExponent(currency));
}
