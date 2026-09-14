export interface OfferInput {
  price: number | null;
  originalPrice: number | null;
  avgRating: number | null;
  reviewCount: number;
}

export function discountPercent(offer: OfferInput): number {
  if (
    !offer.price ||
    !offer.originalPrice ||
    offer.originalPrice <= offer.price
  ) {
    return 0;
  }
  return ((offer.originalPrice - offer.price) / offer.originalPrice) * 100;
}

// Pontuação por regras (não IA generativa, nada inventado): favorece
// desconto real, nota média dos usuários e volume de avaliações — cada
// componente vem de dados reais do produto/feedback, nunca fabricado.
export function scoreOffer(offer: OfferInput): number {
  const discount = discountPercent(offer);
  const ratingScore = (offer.avgRating ?? 0) * 20; // 0-5 estrelas -> 0-100
  const reviewVolumeScore = Math.min(offer.reviewCount, 50) * 2; // teto em 100

  return discount * 0.5 + ratingScore * 0.3 + reviewVolumeScore * 0.2;
}
