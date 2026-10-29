import { BarChart3, Link2, SlidersHorizontal, Rocket } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { BlurFade } from "@/components/magicui/blur-fade";
import { Card } from "@/components/ui/card";

const STEP_KEYS = [
  { key: "generateLink", icon: Link2 },
  { key: "buildCampaign", icon: SlidersHorizontal },
  { key: "publish", icon: Rocket },
  { key: "trackClicks", icon: BarChart3 },
] as const;

export async function HowItWorksSection() {
  const t = await getTranslations("HowItWorks");

  return (
    <section
      id="como-funciona"
      aria-labelledby="how-it-works-heading"
      className="scroll-mt-20 py-section"
    >
      <div className="mx-auto max-w-6xl px-gutter">
        <BlurFade inView>
          <div className="mx-auto max-w-2xl text-center">
            <h2
              id="how-it-works-heading"
              className="text-balance text-3xl font-semibold tracking-tight"
            >
              {t("heading")}
            </h2>
            <p className="mx-auto mt-4 max-w-prose text-lg text-muted-foreground">
              {t("subheading")}
            </p>
          </div>

          <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEP_KEYS.map(({ key, icon: Icon }, index) => (
              <li key={key} className="h-full">
                <Card className="flex h-full flex-col gap-4 p-card">
                  <div className="flex items-center gap-3">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground"
                      aria-hidden="true"
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="text-sm font-medium text-muted-foreground">
                      {t("stepLabel", { number: index + 1 })}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-semibold tracking-tight">{t(`steps.${key}.title`)}</h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {t(`steps.${key}.description`)}
                    </p>
                  </div>
                </Card>
              </li>
            ))}
          </ol>
        </BlurFade>
      </div>
    </section>
  );
}
