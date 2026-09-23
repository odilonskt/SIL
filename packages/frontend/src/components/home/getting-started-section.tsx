import { Check } from "lucide-react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { BlurFade } from "@/components/magicui/blur-fade";
import { MagicCard } from "@/components/magicui/magic-card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const STEPS = [
  {
    key: "signup",
    number: "1",
  },
  {
    key: "connect",
    number: "2",
  },
  {
    key: "create",
    number: "3",
  },
  {
    key: "launch",
    number: "4",
  },
];

export async function GettingStartedSection() {
  const t = await getTranslations("GettingStarted");

  return (
    <section className="border-t border-border/50 py-16 sm:py-24">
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
          {STEPS.map(({ key, number }, index) => (
            <BlurFade key={key} inView delay={0.08 * index}>
              <MagicCard className="rounded-2xl p-6 shadow-sm" gradientOpacity={0.08}>
                <div className="flex flex-col gap-4">
                  <div className="inline-flex h-12 w-12 items-center justify-center rounded-full border-2 border-primary/30 bg-primary/10 text-lg font-bold text-primary">
                    {number}
                  </div>
                  <div>
                    <h3 className="font-semibold">{t(`${key}.title`)}</h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {t(`${key}.description`)}
                    </p>
                  </div>
                  <ul className="space-y-2 pt-2">
                    {[0, 1].map((i) => (
                      <li key={i} className="flex gap-2 text-xs text-muted-foreground">
                        <Check className="h-4 w-4 shrink-0 text-primary" />
                        {t(`${key}.item${i + 1}`)}
                      </li>
                    ))}
                  </ul>
                </div>
              </MagicCard>
            </BlurFade>
          ))}
        </div>

        <BlurFade inView delay={0.3} className="mt-12 text-center">
          <Link
            href="/register"
            className={cn(buttonVariants({ size: "lg" }), "group")}
          >
            {t("cta")}
            <span className="ml-2 transition-transform group-hover:translate-x-1">→</span>
          </Link>
        </BlurFade>
      </div>
    </section>
  );
}
