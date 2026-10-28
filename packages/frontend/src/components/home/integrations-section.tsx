import { Store } from "lucide-react";
import { getTranslations } from "next-intl/server";
import {
  SiAdidas,
  SiAliexpress,
  SiBookingdotcom,
  SiDiscord,
  SiEbay,
  SiEtsy,
  SiExpedia,
  SiHilton,
  SiHp,
  SiIkea,
  SiInstagram,
  SiLeroymerlin,
  SiLine,
  SiNike,
  SiNordvpn,
  SiNotion,
  SiPostiz,
  SiRakuten,
  SiShopee,
  SiSinaweibo,
  SiSky,
  SiSamsung,
  SiTelegram,
  SiTiktok,
  SiTripdotcom,
  SiUnderarmour,
  SiVk,
  SiVodafone,
  SiWechat,
  SiWhatsapp,
  SiX,
} from "react-icons/si";

import { BlurFade } from "@/components/magicui/blur-fade";
import { Marquee } from "@/components/magicui/marquee";

import { IntegrationBadge } from "./integration-badge";

// Cores oficiais de cada marca (fonte: dataset da Simple Icons). Marcas cujo
// logo oficial é preto/branco (X, TikTok Shop, Notion) ficam de fora de
// propósito — pra elas usamos a cor do texto do tema, que já se adapta ao
// dark mode.
const BRAND_COLOR = {
  aliexpress: "#FF4747",
  shopee: "#EE4D2D",
  ebay: "#E53238",
  etsy: "#F16521",
  rakuten: "#BF0000",
  telegram: "#26A5E4",
  discord: "#5865F2",
  whatsapp: "#25D366",
  instagram: "#FF0069",
  postiz: "#612BD3",
  wechat: "#07C160",
  weibo: "#E6162D",
  vk: "#0077FF",
  line: "#00C300",
  leroymerlin: "#78BE20",
  ikea: "#0058A3",
  samsung: "#1428A0",
  expedia: "#191E3B",
  tripdotcom: "#287DFA",
  vodafone: "#E60000",
  sky: "#0072C9",
  nordvpn: "#4687FF",
  bookingdotcom: "#003A9A",
  hp: "#0096D6",
} as const;

// JD.com, Dafiti e Fast Shop não têm logo de marca disponível numa fonte
// confiável (nem ícone vetorial na nossa biblioteca, nem arquivo de logo
// licenciado pra uso) — usamos um ícone genérico de loja nesses casos, em
// vez de inventar ou usar o logo de outra marca no lugar (mesmo caso da
// Lookfantastic entre as marcas globais). Os marketplaces marcados com *
// não têm API própria de afiliados — a geração de link roda pela API
// oficial da Awin (ver nota abaixo do carrossel). Nike, Adidas, Under
// Armour e Hilton ficam sem cor fixa de propósito: a marca oficial deles é
// preto/branco, então a cor do texto do tema já resolve isso sozinha.
const marketplaces = [
  { imageSrc: "/logos/marketplaces/mercado-livre.svg", label: "Mercado Livre" },
  { imageSrc: "/logos/marketplaces/amazon.svg", label: "Amazon" },
  { icon: SiAliexpress, color: BRAND_COLOR.aliexpress, label: "AliExpress" },
  { icon: SiShopee, color: BRAND_COLOR.shopee, label: "Shopee" },
  { imageSrc: "/logos/marketplaces/magazine-luiza.svg", label: "Magazine Luiza*" },
  { imageSrc: "/logos/marketplaces/americanas.svg", label: "Americanas*" },
  { imageSrc: "/logos/marketplaces/casas-bahia.svg", label: "Casas Bahia*" },
  { icon: SiEbay, color: BRAND_COLOR.ebay, label: "eBay" },
  { icon: SiEtsy, color: BRAND_COLOR.etsy, label: "Etsy" },
  { icon: SiTiktok, label: "TikTok Shop" },
  { icon: Store, label: "JD.com" },
  { icon: SiRakuten, color: BRAND_COLOR.rakuten, label: "Rakuten" },
  { imageSrc: "/logos/marketplaces/kabum.png", label: "KaBuM!*" },
  { imageSrc: "/logos/marketplaces/natura.svg", label: "Natura*" },
  { imageSrc: "/logos/marketplaces/netshoes.svg", label: "Netshoes*" },
  { imageSrc: "/logos/marketplaces/centauro.svg", label: "Centauro*" },
  { imageSrc: "/logos/marketplaces/decathlon.svg", label: "Decathlon*" },
  { icon: Store, label: "Dafiti*" },
  { imageSrc: "/logos/marketplaces/renner.svg", label: "Renner*" },
  { imageSrc: "/logos/marketplaces/cea.svg", label: "C&A*" },
  { icon: Store, label: "Fast Shop*" },
  { imageSrc: "/logos/marketplaces/tok-stok.png", label: "Tok&Stok*" },
  { icon: SiLeroymerlin, color: BRAND_COLOR.leroymerlin, label: "Leroy Merlin*" },
  { icon: SiIkea, color: BRAND_COLOR.ikea, label: "Ikea*" },
  { icon: SiNike, label: "Nike*" },
  { icon: SiAdidas, label: "Adidas*" },
  { icon: SiUnderarmour, label: "Under Armour*" },
  { icon: SiSamsung, color: BRAND_COLOR.samsung, label: "Samsung*" },
  { imageSrc: "/logos/marketplaces/dyson.svg", label: "Dyson*" },
  { icon: SiExpedia, color: BRAND_COLOR.expedia, label: "Expedia*" },
  { icon: SiHilton, label: "Hilton*" },
  { icon: SiTripdotcom, color: BRAND_COLOR.tripdotcom, label: "Trip.com*" },
  { imageSrc: "/logos/marketplaces/sephora.svg", label: "Sephora*" },
  { icon: Store, label: "Lookfantastic*" },
  { imageSrc: "/logos/marketplaces/douglas.svg", label: "Douglas*" },
  { icon: SiVodafone, color: BRAND_COLOR.vodafone, label: "Vodafone*" },
  { icon: SiSky, color: BRAND_COLOR.sky, label: "Sky*" },
  { imageSrc: "/logos/marketplaces/wayfair.svg", label: "Wayfair*" },
  { icon: SiNordvpn, color: BRAND_COLOR.nordvpn, label: "NordVPN*" },
  { icon: SiBookingdotcom, color: BRAND_COLOR.bookingdotcom, label: "Booking.com*" },
  { icon: SiHp, color: BRAND_COLOR.hp, label: "HP*" },
];

const channels = [
  { icon: SiTelegram, color: BRAND_COLOR.telegram, label: "Telegram" },
  { icon: SiDiscord, color: BRAND_COLOR.discord, label: "Discord" },
  { icon: SiWhatsapp, color: BRAND_COLOR.whatsapp, label: "WhatsApp" },
  { icon: SiInstagram, color: BRAND_COLOR.instagram, label: "Instagram" },
  { icon: SiX, label: "X" },
  { icon: SiPostiz, color: BRAND_COLOR.postiz, label: "Postiz" },
  { icon: SiWechat, color: BRAND_COLOR.wechat, label: "WeChat" },
  { icon: SiSinaweibo, color: BRAND_COLOR.weibo, label: "Weibo" },
  { icon: SiVk, color: BRAND_COLOR.vk, label: "VK" },
  { icon: SiLine, color: BRAND_COLOR.line, label: "LINE" },
  { icon: SiNotion, label: "Notion" },
];

export async function IntegrationsSection() {
  const t = await getTranslations("Integrations");

  return (
    <section
      id="integracoes"
      aria-labelledby="integrations-heading"
      className="scroll-mt-20 py-section"
    >
      <div className="mx-auto max-w-6xl px-gutter">
        <BlurFade inView>
          <div className="mx-auto max-w-2xl text-center">
            <h2
              id="integrations-heading"
              className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl"
            >
              {t("heading")}
            </h2>
            <p className="mx-auto mt-4 max-w-prose text-lg text-muted-foreground">
              {t("subheading")}
            </p>
          </div>
        </BlurFade>

        <div className="mt-8 space-y-8">
          <div>
            <h3 className="mb-4 text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("marketplacesLabel")}
            </h3>
            <div className="marquee-fade">
              <Marquee pauseOnHover className="[--duration:40s]">
                {marketplaces.map((item) => (
                  <IntegrationBadge
                    key={item.label}
                    icon={item.icon}
                    imageSrc={"imageSrc" in item ? item.imageSrc : undefined}
                    color={"color" in item ? item.color : undefined}
                    label={item.label}
                  />
                ))}
              </Marquee>
            </div>
            <p className="mx-auto mt-4 flex max-w-prose flex-wrap items-center justify-center gap-2 text-center text-xs text-muted-foreground">
              * geram link de afiliado através da{" "}
              <img
                src="/logos/partners/awin.svg"
                alt="Awin"
                className="inline-block h-3.5 w-auto align-text-bottom dark:invert"
              />
              , rede oficial de afiliados dessas lojas.
            </p>
          </div>

          <div>
            <h3 className="mb-4 text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("channelsLabel")}
            </h3>
            <div className="marquee-fade">
              <Marquee reverse pauseOnHover className="[--duration:30s]">
                {channels.map((item) => (
                  <IntegrationBadge
                    key={item.label}
                    icon={item.icon}
                    color={"color" in item ? item.color : undefined}
                    label={item.label}
                  />
                ))}
              </Marquee>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
