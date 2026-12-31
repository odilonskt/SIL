const DAY_MS = 86_400_000;

export interface PriceSighting {
  price: number;
  capturedAt: Date;
  lastSeenAt: Date;
}

export interface DiscountRules {
  windowDays: number;
  minHistoryDays: number;
  minMarginPercent: number;
}

/**
 * Preço "de" que o nosso histórico sustenta, ou nulo (BR-CONT-013). A loja sozinha não basta: o preço atual precisa
 * estar abaixo da mediana do que vimos na janela E abaixo do preço anterior que a loja informa. Só conta o tempo entre
 * a primeira e a última vez que cada preço foi visto: uma consulta isolada não prova nada.
 */
export function verifiedReferencePrice(
  history: PriceSighting[],
  price: number,
  originalPrice: number | undefined,
  now: Date,
  rules: DiscountRules,
): number | null {
  if (originalPrice === undefined || !(originalPrice > price)) return null;

  const windowStart = now.getTime() - rules.windowDays * DAY_MS;
  const spans = history
    .map((s) => ({
      price: s.price,
      ms: s.lastSeenAt.getTime() - Math.max(s.capturedAt.getTime(), windowStart),
    }))
    .filter((s) => s.ms > 0)
    .sort((a, b) => a.price - b.price);
  const total = spans.reduce((sum, s) => sum + s.ms, 0);
  if (total === 0 || total < rules.minHistoryDays * DAY_MS) return null;

  // Mediana ponderada pelo tempo; no empate fica o preço menor (o lado que promete menos).
  let seen = 0;
  const median = spans.find((s) => (seen += s.ms) >= total / 2)!.price;
  if (price > median * (1 - rules.minMarginPercent / 100)) return null;

  return Math.min(median, originalPrice);
}
