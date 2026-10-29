import { Package, Zap, Database, Shield } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { BlurFade } from "@/components/magicui/blur-fade";
import { Card } from "@/components/ui/card";

const FEATURES = [
  { key: "multiMarketplace", icon: Package },
  { key: "automation", icon: Zap },
  { key: "tracking", icon: Database },
  { key: "privacy", icon: Shield },
] as const;

export async function FeaturesSection() {
  const t = await getTranslations("Features");

  return (
    <section className="py-section">
      <div className="mx-auto max-w-6xl px-gutter">
        <BlurFade inView>
          <div className="mx-auto mb-8 max-w-2xl text-center">
            <h2 className="text-balance text-3xl font-semibold tracking-tight">{t("heading")}</h2>
            <p className="mx-auto mt-4 max-w-prose text-lg text-muted-foreground">
              {t("subheading")}
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(({ key, icon: Icon }) => (
              <Card key={key} className="flex flex-col gap-4 p-card">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-foreground">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-semibold tracking-tight">{t(`${key}.title`)}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{t(`${key}.description`)}</p>
                </div>
              </Card>
            ))}
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
