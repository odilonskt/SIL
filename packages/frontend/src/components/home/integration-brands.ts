/**
 * Cor oficial da marca por id (marketplaces e canais da seção de integrações), usada no ícone vetorial e no
 * destaque de hover do card. Fica em `.ts` porque o guard de minimalismo proíbe hex em `.tsx` da Landing.
 *
 * shortcut: hex copiado do simple-icons 13.21.0; revisar se a marca mudar.
 *
 * Sem entrada de propósito (o card fica neutro, sem chutar cor): Trip.com, Booking.com e Postiz (fora do dataset) e
 * os ícones genéricos de loja (JD.com, Dafiti, Fast Shop, Lookfantastic), para não parecer uma logo inventada. Os
 * logos em arquivo já carregam a própria cor.
 */
export const BRAND_COLORS: Readonly<Record<string, string>> = {
  // Marketplaces
  aliexpress: "#FF4747",
  shopee: "#EE4D2D",
  ebay: "#E53238",
  etsy: "#F16521",
  rakuten: "#BF0000",
  "leroy-merlin": "#78BE20",
  ikea: "#0058A3",
  nike: "#111111",
  adidas: "#000000",
  "under-armour": "#1D1D1D",
  samsung: "#1428A0",
  expedia: "#191E3B",
  hilton: "#231F20",
  vodafone: "#E60000",
  sky: "#0072C9",
  nordvpn: "#4687FF",
  hp: "#0096D6",
  // Canais
  telegram: "#26A5E4",
  discord: "#5865F2",
  whatsapp: "#25D366",
  instagram: "#FF0069",
  x: "#000000",
  wechat: "#07C160",
  weibo: "#E6162D",
  vk: "#0077FF",
  line: "#00C300",
  notion: "#000000",
};
