/**
 * Ofertas de EXEMPLO da vitrine: números ilustrativos (o card mostra o selo "Exemplo" e o aviso),
 * nunca dados reais. Valores em centavos, formatados em runtime pelo card; nenhum preço literal em texto.
 * Textos em messages (Showcase). `color`/`textColor`: cor da marca do marketplace e a cor de contraste.
 */
export const SHOWCASE_OFFERS = [
  {
    id: "headphones",
    image: "/demo/offer-headphones.webp",
    marketplace: {
      name: "Mercado Livre",
      logo: "/logos/marketplaces/mercado-livre.svg",
      color: "#FFE600",
      textColor: "#2D3277",
    },
    trending: true,
    salesTier: "high",
    price: { originalCents: 29900, currentCents: 19900, pixCents: 18900, installments: 10 },
    shortLink: "seu-link.exemplo/fone",
  },
  {
    id: "bottle",
    image: "/demo/offer-bottle.webp",
    marketplace: {
      name: "Amazon",
      logo: "/logos/marketplaces/amazon.svg",
      color: "#FF9900",
      textColor: "#111111",
    },
    trending: false,
    salesTier: "mid",
    price: { originalCents: 12900, currentCents: 8900, pixCents: 8400, installments: 6 },
    shortLink: "seu-link.exemplo/garrafa",
  },
  {
    id: "backpack",
    image: "/demo/offer-backpack.webp",
    marketplace: {
      name: "Magazine Luiza",
      logo: "/logos/marketplaces/magazine-luiza.svg",
      color: "#0086FF",
      textColor: "#111111", // branco sobre este azul dá 3,6:1; o escuro passa de 4,5:1 (AA)
    },
    trending: true,
    salesTier: "low",
    price: { originalCents: 24900, currentCents: 17900, pixCents: 16900, installments: 10 },
    shortLink: "seu-link.exemplo/mochila",
  },
] as const;

export type ShowcaseOffer = (typeof SHOWCASE_OFFERS)[number];

export function discountPct(price: ShowcaseOffer["price"]): number {
  return Math.round((1 - price.currentCents / price.originalCents) * 100);
}
