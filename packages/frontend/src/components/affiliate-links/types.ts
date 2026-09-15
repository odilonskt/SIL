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
  | "TIKTOK_SHOP";

export type SupportedMarketplace = "MERCADO_LIVRE" | "AMAZON";

/** Únicos marketplaces com integração real implementada no backend hoje. */
export const SUPPORTED_MARKETPLACES: SupportedMarketplace[] = ["MERCADO_LIVRE", "AMAZON"];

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
