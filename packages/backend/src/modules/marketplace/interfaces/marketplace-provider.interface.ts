export interface AffiliateLinkInput {
  productUrl: string;
  affiliateTag: string;
}

export interface AffiliateLinkResult {
  generatedUrl: string;
}

export interface ProductData {
  title: string;
  price?: number;
  originalPrice?: number;
  currency?: string;
  imageUrl?: string;
  availability?: string;
  description?: string;
}

export interface MarketplaceProvider {
  generateAffiliateLink(input: AffiliateLinkInput): Promise<AffiliateLinkResult>;
  validateProductUrl(url: string): Promise<ProductData>;
  /** Host da URL pertence a este marketplace? Ausente = provider sem allow-list (ex.: Awin genérica). */
  acceptsTargetUrl?(url: URL): boolean;
}
