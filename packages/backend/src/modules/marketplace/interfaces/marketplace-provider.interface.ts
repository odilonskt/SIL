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
  currency?: string;
  imageUrl?: string;
  availability?: string;
}

export interface MarketplaceProvider {
  generateAffiliateLink(input: AffiliateLinkInput): Promise<AffiliateLinkResult>;
  validateProductUrl(url: string): Promise<ProductData>;
}
