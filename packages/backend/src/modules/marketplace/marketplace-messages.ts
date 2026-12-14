import { Marketplace } from '../../../generated/prisma/client';
import { getCredentialSchema } from './marketplace-credential-schema';

/**
 * Nome da loja como o usuário vê na tela (mesmos textos de MARKETPLACE_LABEL no front).
 * Mensagens de erro usam isto em vez do valor do enum ("Shopee", não "SHOPEE").
 */
export const MARKETPLACE_LABEL: Record<Marketplace, string> = {
  MERCADO_LIVRE: 'Mercado Livre',
  AMAZON: 'Amazon',
  ALIEXPRESS: 'AliExpress',
  SHOPEE: 'Shopee',
  MAGAZINE_LUIZA: 'Magazine Luiza',
  AMERICANAS: 'Americanas',
  CASAS_BAHIA: 'Casas Bahia',
  EBAY: 'eBay',
  ETSY: 'Etsy',
  TIKTOK_SHOP: 'TikTok Shop',
  JD_COM: 'JD.com',
  RAKUTEN: 'Rakuten',
  LAZADA: 'Lazada',
  KABUM: 'KaBuM!',
  NATURA: 'Natura',
  NETSHOES: 'Netshoes',
  CENTAURO: 'Centauro',
  DECATHLON: 'Decathlon',
  DAFITI: 'Dafiti',
  RENNER: 'Renner',
  CEA: 'C&A',
  FAST_SHOP: 'Fast Shop',
  TOK_STOK: 'Tok&Stok',
  LEROY_MERLIN: 'Leroy Merlin',
  IKEA: 'Ikea',
  AWIN_OUTRAS: 'Awin — outras lojas',
  NIKE: 'Nike',
  ADIDAS: 'Adidas',
  UNDER_ARMOUR: 'Under Armour',
  SAMSUNG: 'Samsung',
  DYSON: 'Dyson',
  EXPEDIA: 'Expedia',
  HILTON: 'Hilton',
  TRIP_COM: 'Trip.com',
  SEPHORA: 'Sephora',
  LOOKFANTASTIC: 'Lookfantastic',
  DOUGLAS: 'Douglas',
  VODAFONE: 'Vodafone',
  SKY: 'Sky',
  WAYFAIR: 'Wayfair',
  NORDVPN: 'NordVPN',
  BOOKING_COM: 'Booking.com',
  HP: 'HP',
  TEMU: 'Temu',
};

/** Faltam as chaves de API da loja (ex.: AppID e chave da Shopee). Mesmo texto ao gerar link e na prévia (#926). */
export function missingStoreKeysMessage(storeLabel: string): string {
  return `Para usar a loja ${storeLabel}, cadastre suas chaves em Credenciais.`;
}

/**
 * Falta a credencial do usuário para a loja. Lojas com chave de API própria ou da Awin pedem
 * as chaves; as de ID simples (Mercado Livre, Amazon) pedem o ID de afiliado. Sem rota de API
 * nem valor de enum no texto (#926): a mensagem vai direto para a tela.
 */
export function missingAffiliateTagMessage(marketplace: Marketplace): string {
  const label = MARKETPLACE_LABEL[marketplace] ?? String(marketplace);
  // Mercado Livre: o ID de afiliado é a credencial obrigatória; App ID e Secret Key são opcionais.
  return marketplace === Marketplace.MERCADO_LIVRE ||
    getCredentialSchema(marketplace).format === 'plain'
    ? `Para gerar links da loja ${label}, cadastre seu ID de afiliado em Credenciais.`
    : missingStoreKeysMessage(label);
}
