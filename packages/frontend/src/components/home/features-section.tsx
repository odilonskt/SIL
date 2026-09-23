import { Package, Zap, Database, Shield } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { BlurFade } from "@/components/magicui/blur-fade";
import { MagicCard } from "@/components/magicui/magic-card";

const FEATURES = [
  {
    key: "multiMarketplace",
    icon: Package,
    accent: "bg-blue-500/10 text-blue-500",
  },
  {
    key: "automation",
    icon: Zap,
    accent: "bg-amber-500/10 text-amber-500",
  },
  {
    key: "tracking",
    icon: Database,
    accent: "bg-green-500/10 text-green-500",
  },
  {
    key: "privacy",
    icon: Shield,
    accent: "bg-purple-500/10 text-purple-500",
  },
] as const;

export async function FeaturesSection() {
  const t = await getTranslations("Features");

  return (
    <section className="py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <BlurFade inView>
          <div className="mx-auto mb-12 max-w-2xl text-center">
            <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
              {t("heading")}
            </h2>
            <p className="mt-3 text-lg text-muted-foreground">{t("subheading")}</p>
          </div>
        </BlurFade>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ key, icon: Icon, accent }, index) => (
            <BlurFade key={key} inView delay={0.08 * index}>
              <MagicCard className="rounded-2xl p-6 shadow-sm" gradientOpacity={0.1}>
                <div className="flex flex-col gap-3">
                  <div className={`inline-flex h-10 w-10 items-center justify-center rounded-lg ${accent}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold">{t(`${key}.title`)}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t(`${key}.description`)}
                    </p>
                  </div>
                </div>
              </MagicCard>
            </BlurFade>
          ))}
        </div>
      </div>
    </section>
  );
}
