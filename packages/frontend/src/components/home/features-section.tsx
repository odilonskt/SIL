import { getTranslations } from "next-intl/server";

import { BlurFade } from "@/components/magicui/blur-fade";

import { FeaturesTabs } from "./features-tabs";
import { ProblemSolution } from "./problem-solution";

export async function FeaturesSection() {
  const t = await getTranslations("Features");

  return (
    <section id="recursos" aria-labelledby="features-heading" className="py-section">
      <div className="mx-auto max-w-6xl px-gutter">
        <BlurFade inView>
          <div className="mx-auto mb-8 max-w-2xl text-center">
            <h2
              id="features-heading"
              className="text-balance text-3xl font-semibold tracking-tight"
            >
              {t("heading")}
            </h2>
            <p className="mx-auto mt-4 max-w-prose text-lg text-muted-foreground">
              {t("subheading")}
            </p>
          </div>
          <ProblemSolution />
          <FeaturesTabs />
        </BlurFade>
      </div>
    </section>
  );
}
