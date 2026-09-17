export type ProductStatus = "PENDING" | "APPROVED" | "REJECTED" | "ARCHIVED";

export interface Category {
  id: string;
  name: string;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  categoryId: string;
  category: Category;
  status: ProductStatus;
  price: number | null;
  originalPrice: number | null;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
  _count: { feedbacks: number; views: number };
}

export type PreviewMarketplace =
  | "MERCADO_LIVRE"
  | "AMAZON"
  | "EBAY"
  | "ETSY"
  | "ALIEXPRESS"
  | "SHOPEE"
  | "JD_COM"
  | "RAKUTEN";

export const PREVIEW_MARKETPLACE_LABEL: Record<PreviewMarketplace, string> = {
  MERCADO_LIVRE: "Mercado Livre",
  AMAZON: "Amazon",
  EBAY: "eBay",
  ETSY: "Etsy",
  ALIEXPRESS: "AliExpress",
  SHOPEE: "Shopee",
  JD_COM: "JD.com",
  RAKUTEN: "Rakuten",
};

/**
 * Dados reais do produto trazidos da API oficial do marketplace (nunca
 * inventados) — todos os campos são opcionais porque cada marketplace
 * retorna um subconjunto diferente.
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

export interface ProductsListResponse {
  products: Product[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export interface ProductStats {
  totalProducts: number;
  totalViews: number;
  totalFeedbacks: number;
}
