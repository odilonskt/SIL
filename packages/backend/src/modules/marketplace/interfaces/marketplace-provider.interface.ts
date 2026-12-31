export interface AffiliateLinkInput {
  productUrl: string;
  affiliateTag: string;
  /** Anunciante da oferta importada; só a Awin genérica usa, no lugar do anunciante da credencial. */
  advertiserId?: string;
  /** Sub-IDs de atribuição (ex.: o id do SalesPostTarget, #479). Só providers com suporte os usam. */
  subIds?: string[];
}

/** Filtros da descoberta de ofertas pela API oficial do marketplace (#479). */
export interface OfferSearchFilter {
  keyword: string;
  minPrice?: number;
  maxPrice?: number;
  /** Desconto mínimo em % (0-100), calculado sobre o preço anterior informado pela API. */
  minDiscountPercent?: number;
  /** Página da API, a partir de 1. */
  page?: number;
  /** Itens por página; o provider aplica o teto da API. */
  limit?: number;
}

export interface DiscoveredOffer {
  externalId: string;
  title: string;
  price: number;
  originalPrice?: number;
  discountPercent?: number;
  imageUrl?: string;
  /** Link de afiliado já devolvido pela API (sem sub-ID). */
  offerLink: string;
  /** Quando o preço foi lido da API: oferta com preço velho não é publicada sozinha. */
  priceCheckedAt: Date;
}

export interface OfferSearchPage {
  offers: DiscoveredOffer[];
  page: number;
  hasNextPage: boolean;
}

/** Provider que descobre ofertas sozinho, sem o cliente colar o link. */
export interface OfferSearchProvider {
  searchOffers(filter: OfferSearchFilter, credential?: string): Promise<OfferSearchPage>;
}

/** Type guard: o provider implementa a busca de ofertas pela API oficial? */
export function isOfferSearchProvider(provider: unknown): provider is OfferSearchProvider {
  return (
    typeof provider === 'object' &&
    provider !== null &&
    typeof (provider as { searchOffers?: unknown }).searchOffers === 'function'
  );
}

export interface AffiliateLinkResult {
  generatedUrl: string;
}

export interface ProductData {
  title: string;
  /** ID do item na loja, para o histórico de preço. Sem ele não há desconto verificado. */
  externalId?: string;
  price?: number;
  originalPrice?: number;
  currency?: string;
  imageUrl?: string;
  availability?: string;
  description?: string;
}

export interface MarketplaceProvider {
  generateAffiliateLink(input: AffiliateLinkInput): Promise<AffiliateLinkResult>;
  /** `credential`: valor decifrado da credencial do usuário dono (JSON), para lojas com chave por usuário; as demais ignoram. */
  validateProductUrl(url: string, credential?: string): Promise<ProductData>;
  /** Host da URL pertence a este marketplace? Ausente = provider sem allow-list (ex.: Awin genérica). */
  acceptsTargetUrl?(url: URL): boolean;
}
