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
  { icon: SiAliexpress, label: "AliExpress" },
  { icon: SiShopee, label: "Shopee" },
  { imageSrc: "/logos/marketplaces/magazine-luiza.svg", label: "Magazine Luiza*" },
  { imageSrc: "/logos/marketplaces/americanas.svg", label: "Americanas*" },
  { imageSrc: "/logos/marketplaces/casas-bahia.svg", label: "Casas Bahia*" },
  { icon: SiEbay, label: "eBay" },
  { icon: SiEtsy, label: "Etsy" },
  { icon: SiTiktok, label: "TikTok Shop" },
  { icon: Store, label: "JD.com" },
  { icon: SiRakuten, label: "Rakuten" },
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
  { icon: SiLeroymerlin, label: "Leroy Merlin*" },
  { icon: SiIkea, label: "Ikea*" },
  { icon: SiNike, label: "Nike*" },
  { icon: SiAdidas, label: "Adidas*" },
  { icon: SiUnderarmour, label: "Under Armour*" },
  { icon: SiSamsung, label: "Samsung*" },
  { imageSrc: "/logos/marketplaces/dyson.svg", label: "Dyson*" },
  { icon: SiExpedia, label: "Expedia*" },
  { icon: SiHilton, label: "Hilton*" },
  { icon: SiTripdotcom, label: "Trip.com*" },
  { imageSrc: "/logos/marketplaces/sephora.svg", label: "Sephora*" },
  { icon: Store, label: "Lookfantastic*" },
  { imageSrc: "/logos/marketplaces/douglas.svg", label: "Douglas*" },
  { icon: SiVodafone, label: "Vodafone*" },
  { icon: SiSky, label: "Sky*" },
  { imageSrc: "/logos/marketplaces/wayfair.svg", label: "Wayfair*" },
  { icon: SiNordvpn, label: "NordVPN*" },
  { icon: SiBookingdotcom, label: "Booking.com*" },
  { icon: SiHp, label: "HP*" },
];

const channels = [
  { icon: SiTelegram, label: "Telegram" },
  { icon: SiDiscord, label: "Discord" },
  { icon: SiWhatsapp, label: "WhatsApp" },
  { icon: SiInstagram, label: "Instagram" },
  { icon: SiX, label: "X" },
  { icon: SiPostiz, label: "Postiz" },
  { icon: SiWechat, label: "WeChat" },
  { icon: SiSinaweibo, label: "Weibo" },
  { icon: SiVk, label: "VK" },
  { icon: SiLine, label: "LINE" },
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
              className="text-balance text-3xl font-semibold tracking-tight"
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
            <h3 className="mb-4 text-center text-sm font-medium text-muted-foreground">
              {t("marketplacesLabel")}
            </h3>
            <div className="marquee-fade">
              <Marquee pauseOnHover className="[--duration:40s]">
                {marketplaces.map((item) => (
                  <IntegrationBadge
                    key={item.label}
                    icon={item.icon}
                    imageSrc={"imageSrc" in item ? item.imageSrc : undefined}
                    label={item.label}
                  />
                ))}
              </Marquee>
            </div>
            <p className="mx-auto mt-4 flex max-w-prose flex-wrap items-center justify-center gap-2 text-center text-sm text-muted-foreground">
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
            <h3 className="mb-4 text-center text-sm font-medium text-muted-foreground">
              {t("channelsLabel")}
            </h3>
            <ul className="flex flex-wrap justify-center gap-4">
              {channels.map((item) => (
                <li key={item.label}>
                  <IntegrationBadge icon={item.icon} label={item.label} className="w-32" />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
