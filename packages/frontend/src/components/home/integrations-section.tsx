import { Store } from "lucide-react";
import { getTranslations } from "next-intl/server";
import {
  SiAliexpress,
  SiDiscord,
  SiEbay,
  SiEtsy,
  SiInstagram,
  SiShopee,
  SiTelegram,
  SiTiktok,
  SiWhatsapp,
} from "react-icons/si";
import { Marquee } from "@/components/magicui/marquee";
import { BlurFade } from "@/components/magicui/blur-fade";
import { IntegrationBadge } from "./integration-badge";

// Nem toda loja tem um logo de marca disponível na nossa biblioteca de
// ícones — usamos um ícone genérico de loja nesses casos, em vez de inventar
// ou usar o logo de outra marca no lugar.
const marketplaces = [
  { icon: Store, label: "Mercado Livre" },
  { icon: Store, label: "Amazon" },
  { icon: SiAliexpress, label: "AliExpress" },
  { icon: SiShopee, label: "Shopee" },
  { icon: Store, label: "Magazine Luiza" },
  { icon: Store, label: "Americanas" },
  { icon: Store, label: "Casas Bahia" },
  { icon: SiEbay, label: "eBay" },
  { icon: SiEtsy, label: "Etsy" },
  { icon: SiTiktok, label: "TikTok Shop" },
];

const channels = [
  { icon: SiTelegram, label: "Telegram" },
  { icon: SiDiscord, label: "Discord" },
  { icon: SiWhatsapp, label: "WhatsApp" },
  { icon: SiInstagram, label: "Instagram" },
];

export async function IntegrationsSection() {
  const t = await getTranslations("Integrations");

  return (
    <section
      id="integracoes"
      aria-labelledby="integrations-heading"
      className="scroll-mt-20 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <BlurFade inView>
          <div className="mx-auto max-w-2xl text-center">
            <h2
              id="integrations-heading"
              className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl"
            >
              {t("heading")}
            </h2>
            <p className="mt-3 text-lg text-muted-foreground">
              {t("subheading")}
            </p>
          </div>
        </BlurFade>

        <div className="mt-12 space-y-10">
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
                    label={item.label}
                  />
                ))}
              </Marquee>
            </div>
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
