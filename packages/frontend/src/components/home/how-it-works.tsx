import { getTranslations } from "next-intl/server";

import { HowItWorksIcon } from "@/components/home/how-it-works-icon";
import { interactiveCard } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const STEPS = ["generate", "schedule", "track"] as const;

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
          {STEPS.map((key, index) => (
            <li
              key={key}
              className={cn("reveal rounded-card border border-border bg-card p-card", interactiveCard)}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex size-11 items-center justify-center rounded-md bg-muted text-foreground">
                  <HowItWorksIcon step={key} />
                </span>
                <span className="text-sm font-medium tabular-nums text-muted-foreground">
                  {String(index + 1).padStart(2, "0")}
                </span>
              </div>
              <h3 className="mt-6 text-lg font-semibold">{t(`${key}.title`)}</h3>
              <p className="mt-2 text-muted-foreground">{t(`${key}.description`)}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
