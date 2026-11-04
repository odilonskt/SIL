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
  SiTripdotcom,
  SiUnderarmour,
  SiVk,
  SiVodafone,
  SiWechat,
  SiWhatsapp,
  SiX,
} from "react-icons/si";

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
  { imageSrc: "/logos/marketplaces/mercado-livre.svg", id: "mercado-livre" },
  { imageSrc: "/logos/marketplaces/amazon.svg", id: "amazon" },
  { icon: SiAliexpress, id: "aliexpress" },
  { icon: SiShopee, id: "shopee" },
  { imageSrc: "/logos/marketplaces/magazine-luiza.svg", id: "magazine-luiza", awin: true },
  { imageSrc: "/logos/marketplaces/americanas.svg", id: "americanas", awin: true },
  { imageSrc: "/logos/marketplaces/casas-bahia.svg", id: "casas-bahia", awin: true },
  { icon: SiEbay, id: "ebay" },
  { icon: SiEtsy, id: "etsy" },
  { icon: Store, id: "jd" },
  { icon: SiRakuten, id: "rakuten" },
  { imageSrc: "/logos/marketplaces/kabum.png", id: "kabum", awin: true },
  { imageSrc: "/logos/marketplaces/natura.svg", id: "natura", awin: true },
  { imageSrc: "/logos/marketplaces/netshoes.svg", id: "netshoes", awin: true },
  { imageSrc: "/logos/marketplaces/centauro.svg", id: "centauro", awin: true },
  { imageSrc: "/logos/marketplaces/decathlon.svg", id: "decathlon", awin: true },
  { icon: Store, id: "dafiti", awin: true },
  { imageSrc: "/logos/marketplaces/renner.svg", id: "renner", awin: true },
  { imageSrc: "/logos/marketplaces/cea.svg", id: "cea", awin: true },
  { icon: Store, id: "fast-shop", awin: true },
  { imageSrc: "/logos/marketplaces/tok-stok.png", id: "tok-stok", awin: true },
  { icon: SiLeroymerlin, id: "leroy-merlin", awin: true },
  { icon: SiIkea, id: "ikea", awin: true },
  { icon: SiNike, id: "nike", awin: true },
  { icon: SiAdidas, id: "adidas", awin: true },
  { icon: SiUnderarmour, id: "under-armour", awin: true },
  { icon: SiSamsung, id: "samsung", awin: true },
  { imageSrc: "/logos/marketplaces/dyson.svg", id: "dyson", awin: true },
  { icon: SiExpedia, id: "expedia", awin: true },
  { icon: SiHilton, id: "hilton", awin: true },
  { icon: SiTripdotcom, id: "trip-com", awin: true },
  { imageSrc: "/logos/marketplaces/sephora.svg", id: "sephora", awin: true },
  { icon: Store, id: "lookfantastic", awin: true },
  { imageSrc: "/logos/marketplaces/douglas.svg", id: "douglas", awin: true },
  { icon: SiVodafone, id: "vodafone", awin: true },
  { icon: SiSky, id: "sky", awin: true },
  { imageSrc: "/logos/marketplaces/wayfair.svg", id: "wayfair", awin: true },
  { icon: SiNordvpn, id: "nordvpn", awin: true },
  { icon: SiBookingdotcom, id: "booking-com", awin: true },
  { icon: SiHp, id: "hp", awin: true },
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
        <div>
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
        </div>

        <div className="mt-8 space-y-8">
          <div>
            <h3 className="mb-4 text-center text-sm font-medium text-muted-foreground">
              {t("marketplacesLabel")}
            </h3>
            <div className="marquee-fade">
              <Marquee pauseOnHover className="[--duration:40s]">
                {marketplaces.map((item) => (
                  <IntegrationBadge
                    key={item.id}
                    icon={"icon" in item ? item.icon : undefined}
                    imageSrc={"imageSrc" in item ? item.imageSrc : undefined}
                    label={t(`stores.${item.id}`) + ("awin" in item ? "*" : "")}
                  />
                ))}
              </Marquee>
            </div>
            <p className="mx-auto mt-4 flex max-w-prose flex-wrap items-center justify-center gap-2 text-center text-sm text-muted-foreground">
              <img
                src="/logos/partners/awin.svg"
                alt=""
                className="inline-block h-3.5 w-auto align-text-bottom dark:invert"
              />
              {t("awinNote")}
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
