/** Ofertas de exemplo do carrossel: números ilustrativos (selo "Exemplo"), nunca dados reais. Textos em messages (Showcase). */
export const SHOWCASE_OFFERS = [
  {
    id: "headphones",
    image: "/demo/offer-headphones.webp",
    marketplace: { name: "Mercado Livre", logo: "/logos/marketplaces/mercado-livre.svg", color: "#FFE600" },
    trending: true,
    salesTier: "high",
    groupDiscountPct: 20,
    automation: "schedule",
    businessUse: "team",
  },
  {
    id: "bottle",
    image: "/demo/offer-bottle.webp",
    marketplace: { name: "Amazon", logo: "/logos/marketplaces/amazon.svg", color: "#FF9900" },
    trending: false,
    salesTier: "mid",
    groupDiscountPct: 15,
    automation: "link",
    businessUse: "coupon",
  },
  {
    id: "backpack",
    image: "/demo/offer-backpack.webp",
    marketplace: { name: "Magazine Luiza", logo: "/logos/marketplaces/magazine-luiza.svg", color: "#0086FF" },
    trending: true,
    salesTier: "low",
    groupDiscountPct: 10,
    automation: "report",
    businessUse: "report",
  },
] as const;

export type ShowcaseOffer = (typeof SHOWCASE_OFFERS)[number];
