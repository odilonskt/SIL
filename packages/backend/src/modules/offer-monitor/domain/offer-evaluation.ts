import { DiscardReason, OfferFacts, OfferFilters } from './monitor.types';

/**
 * Decide se uma oferta (dados oficiais do produto) passa nos filtros do monitor. Pura. A ordem importa e cada filtro
 * recusa sem custo: loja, palavras-chave, desconto. Sem os dois preços, o desconto é desconhecido e o filtro de desconto
 * mínimo reprova (nunca se inventa desconto).
 */
export type Evaluation =
  { ok: true; discountPct: number | null } | { ok: false; reason: DiscardReason };

/** Desconto inteiro em %, ou `null` quando os preços faltam ou não fazem sentido (original <= atual, zero, negativo). */
export function discountPct(price?: number, originalPrice?: number): number | null {
  if (
    price === undefined ||
    originalPrice === undefined ||
    !Number.isFinite(price) ||
    !Number.isFinite(originalPrice) ||
    price <= 0 ||
    originalPrice <= price
  ) {
    return null;
  }
  return Math.round(((originalPrice - price) / originalPrice) * 100);
}

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

function matchesKeywords(title: string, keywords: readonly string[]): boolean {
  if (keywords.length === 0) {
    return true;
  }
  const haystack = normalize(title);
  return keywords.some((keyword) => haystack.includes(normalize(keyword)));
}

export function evaluateOffer(facts: OfferFacts, filters: OfferFilters): Evaluation {
  if (filters.stores.length > 0 && !filters.stores.includes(facts.marketplace)) {
    return { ok: false, reason: 'STORE_NOT_ACCEPTED' };
  }
  if (!matchesKeywords(facts.title, filters.keywords)) {
    return { ok: false, reason: 'NO_KEYWORD_MATCH' };
  }
  const discount = discountPct(facts.price, facts.originalPrice);
  if (filters.minDiscountPct > 0 && (discount === null || discount < filters.minDiscountPct)) {
    return { ok: false, reason: 'BELOW_MIN_DISCOUNT' };
  }
  return { ok: true, discountPct: discount };
}
