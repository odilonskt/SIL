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
  | "LAZADA"
  | "KABUM"
  | "NATURA"
  | "NETSHOES"
  | "CENTAURO"
  | "DECATHLON"
  | "DAFITI"
  | "RENNER"
  | "CEA"
  | "FAST_SHOP"
  | "TOK_STOK"
  | "LEROY_MERLIN"
  | "IKEA"
  | "AWIN_OUTRAS"
  | "NIKE"
  | "ADIDAS"
  | "UNDER_ARMOUR"
  | "SAMSUNG"
  | "DYSON"
  | "EXPEDIA"
  | "HILTON"
  | "TRIP_COM"
  | "SEPHORA"
  | "LOOKFANTASTIC"
  | "DOUGLAS"
  | "VODAFONE"
  | "SKY"
  | "WAYFAIR"
  | "NORDVPN"
  | "BOOKING_COM"
  | "HP"
  | "TEMU";

export type SupportedMarketplace =
  | "MERCADO_LIVRE"
  | "AMAZON"
  | "ALIEXPRESS"
  | "SHOPEE"
  | "JD_COM"
  | "RAKUTEN"
  | "MAGAZINE_LUIZA"
  | "AMERICANAS"
  | "CASAS_BAHIA"
  | "KABUM"
  | "NATURA"
  | "NETSHOES"
  | "CENTAURO"
  | "DECATHLON"
  | "DAFITI"
  | "RENNER"
  | "CEA"
  | "FAST_SHOP"
  | "TOK_STOK"
  | "LEROY_MERLIN"
  | "IKEA"
  | "AWIN_OUTRAS"
  | "NIKE"
  | "ADIDAS"
  | "UNDER_ARMOUR"
  | "SAMSUNG"
  | "DYSON"
  | "EXPEDIA"
  | "HILTON"
  | "TRIP_COM"
  | "SEPHORA"
  | "LOOKFANTASTIC"
  | "DOUGLAS"
  | "VODAFONE"
  | "SKY"
  | "WAYFAIR"
  | "NORDVPN"
  | "BOOKING_COM"
  | "HP"
  | "TEMU";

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
  "MAGAZINE_LUIZA",
  "AMERICANAS",
  "CASAS_BAHIA",
  "KABUM",
  "NATURA",
  "NETSHOES",
  "CENTAURO",
  "DECATHLON",
  "DAFITI",
  "RENNER",
  "CEA",
  "FAST_SHOP",
  "TOK_STOK",
  "LEROY_MERLIN",
  "IKEA",
  "AWIN_OUTRAS",
  "NIKE",
  "ADIDAS",
  "UNDER_ARMOUR",
  "SAMSUNG",
  "DYSON",
  "EXPEDIA",
  "HILTON",
  "TRIP_COM",
  "SEPHORA",
  "LOOKFANTASTIC",
  "DOUGLAS",
  "VODAFONE",
  "SKY",
  "WAYFAIR",
  "NORDVPN",
  "BOOKING_COM",
  "HP",
  "TEMU",
];

/** Lojas com chave de API por usuário (JSON). Espelha OWN_API_FIELDS do backend; `secret` vira campo de senha. */
export const OWN_API_CREDENTIAL_FIELDS: Partial<
  Record<SupportedMarketplace, { key: string; label: string; secret: boolean; required: boolean }[]>
> = {
  SHOPEE: [
    { key: "appId", label: "App ID", secret: false, required: true },
    { key: "secret", label: "Secret", secret: true, required: true },
  ],
  ALIEXPRESS: [
    { key: "appKey", label: "App Key", secret: false, required: true },
    { key: "appSecret", label: "App Secret", secret: true, required: true },
    { key: "trackingId", label: "Tracking ID (opcional)", secret: false, required: false },
  ],
  // O App ID e a Secret Key são do aplicativo do próprio usuário no Mercado Livre e só ligam a prévia do produto.
  MERCADO_LIVRE: [
    { key: "tag", label: "ID de afiliado", secret: false, required: true },
    {
      key: "clientId",
      label: "App ID do seu aplicativo (opcional)",
      secret: false,
      required: false,
    },
    {
      key: "clientSecret",
      label: "Secret Key do aplicativo (opcional)",
      secret: true,
      required: false,
    },
  ],
  RAKUTEN: [
    { key: "affiliateId", label: "ID de afiliado", secret: false, required: true },
    { key: "applicationId", label: "Application ID", secret: true, required: true },
  ],
};

/** Onde achar a chave/ID em cada loja com programa próprio (páginas oficiais; as lojas da Awin usam ui.awin.com). */
export const MARKETPLACE_HELP_URL: Partial<Record<SupportedMarketplace, string>> = {
  MERCADO_LIVRE: "https://www.mercadolivre.com.br/afiliados",
  AMAZON: "https://associados.amazon.com.br/",
  ALIEXPRESS: "https://portals.aliexpress.com/",
  SHOPEE: "https://affiliate.shopee.com.br/",
  JD_COM: "https://union.jd.com/",
  RAKUTEN: "https://webservice.rakuten.co.jp/",
};

/**
 * Marketplaces que não têm API própria de afiliados — a geração de link
 * roda pela API oficial da Awin (rede real, não scraping). Nesses casos a
 * credencial não é um ID simples, e sim um JSON com token da Awin.
 */
export const AWIN_MARKETPLACES: SupportedMarketplace[] = [
  "MAGAZINE_LUIZA",
  "AMERICANAS",
  "CASAS_BAHIA",
  "KABUM",
  "NATURA",
  "NETSHOES",
  "CENTAURO",
  "DECATHLON",
  "DAFITI",
  "RENNER",
  "CEA",
  "FAST_SHOP",
  "TOK_STOK",
  "LEROY_MERLIN",
  "IKEA",
  "AWIN_OUTRAS",
  "NIKE",
  "ADIDAS",
  "UNDER_ARMOUR",
  "SAMSUNG",
  "DYSON",
  "EXPEDIA",
  "HILTON",
  "TRIP_COM",
  "SEPHORA",
  "LOOKFANTASTIC",
  "DOUGLAS",
  "VODAFONE",
  "SKY",
  "WAYFAIR",
  "NORDVPN",
  "BOOKING_COM",
  "HP",
  "TEMU",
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
  KABUM: "KaBuM!",
  NATURA: "Natura",
  NETSHOES: "Netshoes",
  CENTAURO: "Centauro",
  DECATHLON: "Decathlon",
  DAFITI: "Dafiti",
  RENNER: "Renner",
  CEA: "C&A",
  FAST_SHOP: "Fast Shop",
  TOK_STOK: "Tok&Stok",
  LEROY_MERLIN: "Leroy Merlin",
  IKEA: "Ikea",
  AWIN_OUTRAS: "Awin — outras lojas",
  NIKE: "Nike",
  ADIDAS: "Adidas",
  UNDER_ARMOUR: "Under Armour",
  SAMSUNG: "Samsung",
  DYSON: "Dyson",
  EXPEDIA: "Expedia",
  HILTON: "Hilton",
  TRIP_COM: "Trip.com",
  SEPHORA: "Sephora",
  LOOKFANTASTIC: "Lookfantastic",
  DOUGLAS: "Douglas",
  VODAFONE: "Vodafone",
  SKY: "Sky",
  WAYFAIR: "Wayfair",
  NORDVPN: "NordVPN",
  BOOKING_COM: "Booking.com",
  HP: "HP",
  TEMU: "Temu",
};

export interface MarketplaceTag {
  id: string;
  marketplace: Marketplace;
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
