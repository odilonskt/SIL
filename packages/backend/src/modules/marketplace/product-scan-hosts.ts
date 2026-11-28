import { Marketplace } from '../../../generated/prisma/client';

/**
 * Hosts EXATOS que o scanner de página de produto (BR-MON-006) pode ler, por loja. Vem ALÉM do `acceptsTargetUrl` do
 * provider (que é aberto: qualquer subdomínio passa, e precisa continuar assim para gerar link de afiliado): um
 * subdomínio abandonado ou tomado de uma loja grande não pode servir HTML hostil ao backend. Comparação de string do
 * hostname já normalizado pelo `URL`, sem curinga nem sufixo.
 *
 * - `pages`: hosts de página de produto. Só o que o padrão do provider prova (apex e `www.`) mais os subdomínios de
 *   produto conhecidos das grandes. Não invente host: acrescente aqui quando for confirmado.
 * - `images`: CDNs de imagem do ecossistema da loja. Fora delas, a imagem só passa se vier de um host de `pages`.
 *
 * Loja SEM entrada não é lida (a pré-visualização segue só pela API oficial, sem erro).
 */
export interface ProductScanHosts {
  pages: readonly string[];
  images: readonly string[];
}

const NO_CDN: readonly string[] = [];

/** `adidas.com` => [`adidas.com`, `www.adidas.com`]: listas explícitas, sem curinga. */
const apexAndWww = (...domains: string[]): string[] => domains.flatMap((d) => [d, `www.${d}`]);

export const PRODUCT_SCAN_HOSTS: Partial<Record<Marketplace, ProductScanHosts>> = {
  MERCADO_LIVRE: {
    pages: [
      'produto.mercadolivre.com.br',
      ...apexAndWww('mercadolivre.com.br'),
      ...apexAndWww(
        'mercadolibre.com',
        'mercadolibre.com.br',
        'mercadolibre.com.ar',
        'mercadolibre.com.mx',
        'mercadolibre.com.co',
        'mercadolibre.com.cl',
        'mercadolibre.com.pe',
        'mercadolibre.com.uy',
        'mercadolibre.com.ve',
        'mercadolibre.com.ec',
        'mercadolibre.com.bo',
        'mercadolibre.com.py',
        'mercadolibre.com.cr',
        'mercadolibre.com.do',
        'mercadolibre.com.gt',
        'mercadolibre.com.hn',
        'mercadolibre.com.ni',
        'mercadolibre.com.pa',
        'mercadolibre.com.sv',
      ),
    ],
    images: ['http2.mlstatic.com'],
  },
  AMAZON: {
    pages: apexAndWww(
      'amazon.com.br',
      'amazon.com',
      'amazon.com.mx',
      'amazon.com.au',
      'amazon.co.uk',
      'amazon.de',
      'amazon.es',
      'amazon.fr',
      'amazon.it',
      'amazon.ca',
      'amazon.co.jp',
    ),
    images: ['m.media-amazon.com', 'images-na.ssl-images-amazon.com'],
  },
  ALIEXPRESS: {
    pages: [
      'www.aliexpress.com',
      'pt.aliexpress.com',
      'www.aliexpress.us',
      ...apexAndWww('aliexpress.com.br'),
    ],
    images: ['ae01.alicdn.com'],
  },
  SHOPEE: { pages: apexAndWww('shopee.com.br'), images: NO_CDN },
  MAGAZINE_LUIZA: { pages: apexAndWww('magazineluiza.com.br'), images: NO_CDN },
  AMERICANAS: { pages: apexAndWww('americanas.com.br'), images: NO_CDN },
  CASAS_BAHIA: { pages: apexAndWww('casasbahia.com.br'), images: NO_CDN },
  EBAY: { pages: apexAndWww('ebay.com', 'ebay.com.br', 'ebay.co.uk', 'ebay.de'), images: NO_CDN },
  ETSY: { pages: apexAndWww('etsy.com'), images: NO_CDN },
  JD_COM: { pages: apexAndWww('jd.com'), images: NO_CDN },
  RAKUTEN: { pages: apexAndWww('rakuten.co.jp'), images: NO_CDN },
  KABUM: { pages: apexAndWww('kabum.com.br'), images: NO_CDN },
  NATURA: { pages: apexAndWww('natura.com.br'), images: NO_CDN },
  NETSHOES: { pages: apexAndWww('netshoes.com.br'), images: NO_CDN },
  CENTAURO: { pages: apexAndWww('centauro.com.br'), images: NO_CDN },
  DECATHLON: { pages: apexAndWww('decathlon.com.br'), images: NO_CDN },
  DAFITI: { pages: apexAndWww('dafiti.com.br'), images: NO_CDN },
  RENNER: { pages: apexAndWww('lojasrenner.com.br'), images: NO_CDN },
  CEA: { pages: apexAndWww('cea.com.br'), images: NO_CDN },
  FAST_SHOP: { pages: apexAndWww('fastshop.com.br'), images: NO_CDN },
  TOK_STOK: { pages: apexAndWww('tokstok.com.br'), images: NO_CDN },
  LEROY_MERLIN: { pages: apexAndWww('leroymerlin.com.br'), images: NO_CDN },
  IKEA: { pages: apexAndWww('ikea.com'), images: NO_CDN },
  NIKE: { pages: apexAndWww('nike.com'), images: NO_CDN },
  ADIDAS: { pages: apexAndWww('adidas.com'), images: NO_CDN },
  UNDER_ARMOUR: { pages: apexAndWww('underarmour.com'), images: NO_CDN },
  SAMSUNG: { pages: apexAndWww('samsung.com'), images: NO_CDN },
  DYSON: {
    pages: apexAndWww('dyson.com', 'dyson.co.uk', 'dyson.de', 'dyson.fr', 'dyson.at'),
    images: NO_CDN,
  },
  EXPEDIA: {
    pages: apexAndWww('expedia.com', 'expedia.co.uk', 'expedia.mx', 'expedia.ca'),
    images: NO_CDN,
  },
  HILTON: { pages: apexAndWww('hilton.com'), images: NO_CDN },
  TRIP_COM: { pages: apexAndWww('trip.com'), images: NO_CDN },
  SEPHORA: {
    pages: apexAndWww('sephora.com', 'sephora.fr', 'sephora.de', 'sephora.it', 'sephora.es'),
    images: NO_CDN,
  },
  LOOKFANTASTIC: { pages: apexAndWww('lookfantastic.com'), images: NO_CDN },
  DOUGLAS: {
    pages: apexAndWww('douglas.de', 'douglas.nl', 'douglas.pl', 'douglas.at', 'douglas.fr'),
    images: NO_CDN,
  },
  VODAFONE: { pages: apexAndWww('vodafone.co.uk'), images: NO_CDN },
  SKY: { pages: apexAndWww('sky.com'), images: NO_CDN },
  WAYFAIR: {
    pages: apexAndWww('wayfair.com', 'wayfair.co.uk', 'wayfair.de', 'wayfair.ca'),
    images: NO_CDN,
  },
  NORDVPN: { pages: apexAndWww('nordvpn.com'), images: NO_CDN },
  BOOKING_COM: { pages: apexAndWww('booking.com'), images: NO_CDN },
  HP: { pages: apexAndWww('hp.com'), images: NO_CDN },
  TEMU: { pages: apexAndWww('temu.com'), images: NO_CDN },
};

/** Página: o host tem de estar em `pages` (o scanner ainda exige o `acceptsTargetUrl` do provider). */
export function isScanPageHost(marketplace: Marketplace, host: string): boolean {
  return PRODUCT_SCAN_HOSTS[marketplace]?.pages.includes(host) === true;
}

/** CDN de imagem da loja (`images`); host de página como imagem é decidido no scanner, junto do provider. */
export function isScanCdnHost(marketplace: Marketplace, host: string): boolean {
  return PRODUCT_SCAN_HOSTS[marketplace]?.images.includes(host) === true;
}
