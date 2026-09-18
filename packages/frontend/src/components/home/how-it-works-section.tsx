import { BarChart3, Link2, SlidersHorizontal, Rocket } from "lucide-react";
import { getTranslations } from "next-intl/server";
import {
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { MagicCard } from "@/components/magicui/magic-card";
import { BlurFade } from "@/components/magicui/blur-fade";
import { IntegrationFlowDiagram } from "@/components/home/integration-flow-diagram";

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
      className="scroll-mt-20 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <BlurFade inView>
          <div className="mx-auto max-w-2xl text-center">
            <h2
              id="how-it-works-heading"
              className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl"
            >
              {t("heading")}
            </h2>
            <p className="mt-3 text-lg text-muted-foreground">
              {t("subheading")}
            </p>
          </div>
        </BlurFade>

        <ol className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEP_KEYS.map(({ key, icon: Icon }, index) => (
            <li key={key} className="h-full">
              <BlurFade inView delay={0.08 * index} className="h-full">
                <MagicCard
                  className="h-full rounded-2xl shadow-sm"
                  gradientOpacity={0.12}
                >
                  <CardHeader>
                    <div className="flex items-center gap-3">
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
                        aria-hidden="true"
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="text-sm font-medium text-muted-foreground">
                        {t("stepLabel", { number: index + 1 })}
                      </span>
                    </div>
                    <CardTitle className="pt-2 text-base font-semibold">
                      {t(`steps.${key}.title`)}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <CardDescription>
                      {t(`steps.${key}.description`)}
                    </CardDescription>
                  </CardContent>
                </MagicCard>
              </BlurFade>
            </li>
          ))}
        </ol>

        <BlurFade inView delay={0.3} className="mt-10">
          <IntegrationFlowDiagram caption="Do marketplace ao seu canal de divulgação, automaticamente." />
        </BlurFade>
      </div>
    </section>
  );
}
