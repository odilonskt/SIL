import type { Marketplace } from "@/components/affiliate-links/types";
import type { SocialPlatform } from "@/components/automations/types";

/**
 * Ponto único dos logos de lojas e canais (arquivos em `public/logos`; origem e regras em
 * `public/logos/README.md`). `null` = ainda sem arquivo: a interface mostra a inicial.
 * O tipo `Record` obriga a decidir o logo de toda loja ou canal novo; o teste confere também o
 * enum do Prisma e se cada arquivo existe e segue a regra de segurança.
 */
export const MARKETPLACE_LOGOS: Readonly<Record<Marketplace, string | null>> = {
  MERCADO_LIVRE: "/logos/marketplaces/mercado-livre.svg",
  AMAZON: "/logos/marketplaces/amazon.svg",
  ALIEXPRESS: null,
  SHOPEE: null,
  MAGAZINE_LUIZA: "/logos/marketplaces/magazine-luiza.svg",
  AMERICANAS: "/logos/marketplaces/americanas.svg",
  CASAS_BAHIA: "/logos/marketplaces/casas-bahia.svg",
  EBAY: null,
  ETSY: null,
  TIKTOK_SHOP: null,
  JD_COM: null,
  RAKUTEN: null,
  LAZADA: null,
  KABUM: "/logos/marketplaces/kabum.webp",
  NATURA: "/logos/marketplaces/natura.svg",
  NETSHOES: "/logos/marketplaces/netshoes.svg",
  CENTAURO: "/logos/marketplaces/centauro.svg",
  DECATHLON: "/logos/marketplaces/decathlon.svg",
  DAFITI: null,
  RENNER: "/logos/marketplaces/renner.svg",
  CEA: "/logos/marketplaces/cea.svg",
  FAST_SHOP: null,
  TOK_STOK: "/logos/marketplaces/tok-stok.png",
  LEROY_MERLIN: null,
  IKEA: null,
  AWIN_OUTRAS: "/logos/partners/awin.svg",
  NIKE: null,
  ADIDAS: null,
  UNDER_ARMOUR: null,
  SAMSUNG: null,
  DYSON: "/logos/marketplaces/dyson.svg",
  EXPEDIA: null,
  HILTON: null,
  TRIP_COM: null,
  SEPHORA: "/logos/marketplaces/sephora.svg",
  LOOKFANTASTIC: null,
  DOUGLAS: "/logos/marketplaces/douglas.svg",
  VODAFONE: null,
  SKY: null,
  WAYFAIR: "/logos/marketplaces/wayfair.svg",
  NORDVPN: null,
  BOOKING_COM: null,
  HP: null,
  TEMU: null,
};

/**
 * Canais do enum `SocialPlatform` do backend. `SAAS_FEED` (feed interno do SaaS) não está no tipo do
 * front-end porque não é um canal que o usuário conecta, mas aparece no admin e na análise por canal.
 */
export type ChannelLogoKey = SocialPlatform | "SAAS_FEED";

/** Variantes do WhatsApp (grupos, envio assistido) usam o mesmo logo quando ele existir. */
export const CHANNEL_LOGOS: Readonly<Record<ChannelLogoKey, string | null>> = {
  TELEGRAM: "/logos/channels/telegram.svg",
  DISCORD: "/logos/channels/discord.svg",
  WHATSAPP: null,
  WHATSAPP_ZAPI: null,
  WHATSAPP_ASSISTED: null,
  INSTAGRAM: null,
  X: null,
  TIKTOK_SHOP: null,
  POSTIZ: null,
  WECHAT: null,
  WEIBO: null,
  VK: null,
  LINE: null,
  NOTION: null,
  SAAS_FEED: null,
};

/** Aceita `string` porque o valor vem da API; loja desconhecida não tem logo. */
export function marketplaceLogoSrc(marketplace: string): string | null {
  return Object.hasOwn(MARKETPLACE_LOGOS, marketplace)
    ? MARKETPLACE_LOGOS[marketplace as Marketplace]
    : null;
}

export function channelLogoSrc(platform: string): string | null {
  return Object.hasOwn(CHANNEL_LOGOS, platform) ? CHANNEL_LOGOS[platform as ChannelLogoKey] : null;
}
