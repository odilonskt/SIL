import { BarChart3, CalendarClock, Link2 } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { AnimatedIcon } from "@/components/ui/animated-icon";

const STEPS = [
  { key: "generate", icon: Link2 },
  { key: "schedule", icon: CalendarClock },
  { key: "track", icon: BarChart3 },
] as const;

// Três passos, sem número de resultado nem prazo (só descreve o fluxo real do produto).
export async function HowItWorks() {
  const t = await getTranslations("Features.steps");

  return (
    <section id="como-funciona" aria-labelledby="steps-heading" className="scroll-mt-20 py-section">
      <div className="mx-auto max-w-6xl px-gutter">
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="steps-heading" className="text-balance text-3xl font-semibold tracking-tight">
            {t("heading")}
          </h2>
          <p className="mx-auto mt-4 max-w-prose text-lg text-muted-foreground">
            {t("description")}
          </p>
        </div>
        <ol className="mt-10 grid gap-6 md:grid-cols-3">
          {STEPS.map(({ key, icon }, index) => (
            <li
              key={key}
              className="rounded-xl border border-border bg-card p-card transition-colors duration-300 ease-out hover:border-primary"
            >
              <span className="inline-flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <AnimatedIcon icon={icon} className="size-5" />
              </span>
              <h3 className="mt-4 font-semibold tracking-tight">
                <span className="text-muted-foreground">{index + 1}. </span>
                {t(`${key}.title`)}
              </h3>
              <p className="mt-2 text-sm text-muted-foreground">{t(`${key}.description`)}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
