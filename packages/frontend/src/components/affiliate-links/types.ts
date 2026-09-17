export type Marketplace =
  | "MERCADO_LIVRE"
  | "AMAZON"
  | "ALIEXPRESS"
  | "SHOPEE"
  | "MAGAZINE_LUIZA"
  | "AMERICANAS"
  | "CASAS_BAHIA"
  | "EBAY"
  | "ETSY"
  | "TIKTOK_SHOP"
  | "JD_COM"
  | "RAKUTEN"
  | "LAZADA";

export type SupportedMarketplace =
  | "MERCADO_LIVRE"
  | "AMAZON"
  | "ALIEXPRESS"
  | "SHOPEE"
  | "JD_COM"
  | "RAKUTEN";

/**
 * Únicos marketplaces cuja geração de link de afiliado (não só consulta de
 * produto) está realmente implementada no backend hoje — eBay e Etsy têm
 * integração pra dados de produto, mas a geração de link deles depende de
 * uma rede de afiliados externa ainda não configurada, então ficam de fora
 * desta lista até isso existir. LAZADA fica de fora pelo mesmo motivo: o
 * programa de afiliados dela roda via redes terceiras, sem API first-party
 * de geração de link.
 */
export const SUPPORTED_MARKETPLACES: SupportedMarketplace[] = [
  "MERCADO_LIVRE",
  "AMAZON",
  "ALIEXPRESS",
  "SHOPEE",
  "JD_COM",
  "RAKUTEN",
];

export const MARKETPLACE_LABEL: Record<Marketplace, string> = {
  MERCADO_LIVRE: "Mercado Livre",
  AMAZON: "Amazon",
  ALIEXPRESS: "AliExpress",
  SHOPEE: "Shopee",
  MAGAZINE_LUIZA: "Magazine Luiza",
  AMERICANAS: "Americanas",
  CASAS_BAHIA: "Casas Bahia",
  EBAY: "eBay",
  ETSY: "Etsy",
  TIKTOK_SHOP: "TikTok Shop",
  JD_COM: "JD.com",
  RAKUTEN: "Rakuten",
  LAZADA: "Lazada",
};

export interface MarketplaceTag {
  id: string;
  marketplace: Marketplace;
  affiliateTag: string;
  updatedAt: string;
}

export interface AffiliateLink {
  id: string;
  marketplace: Marketplace;
  input: string;
  generatedUrl: string;
  productId: string | null;
  createdAt: string;
  shortUrl: string;
}

export interface AffiliateLinkAnalyticsEntry {
  id: string;
  marketplace: Marketplace;
  product: { id: string; name: string } | null;
  clicks: number;
  createdAt: string;
}

export interface AffiliateLinkAnalytics {
  totalLinks: number;
  totalClicks: number;
  links: AffiliateLinkAnalyticsEntry[];
}

export interface ProductOption {
  id: string;
  name: string;
}

/**
 * Dados reais do produto trazidos da API oficial do marketplace (nunca
 * inventados) — todos os campos são opcionais porque cada marketplace
 * retorna um subconjunto diferente, e a própria API pode simplesmente não
 * ter um dado específico pro produto consultado.
 */
export interface ProductPreview {
  title: string;
  price?: number;
  originalPrice?: number;
  currency?: string;
  imageUrl?: string;
  availability?: string;
  description?: string;
}
