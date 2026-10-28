import { Zap, BarChart3, Link2 } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { BlurFade } from "@/components/magicui/blur-fade";
import { MagicCard } from "@/components/magicui/magic-card";

const BENEFITS = [
  {
    key: "automation",
    icon: Zap,
    color: "from-blue-500 to-cyan-500",
  },
  {
    key: "analytics",
    icon: BarChart3,
    color: "from-purple-500 to-pink-500",
  },
  {
    key: "integration",
    icon: Link2,
    color: "from-orange-500 to-red-500",
  },
] as const;

export async function BenefitsSection() {
  const t = await getTranslations("Benefits");

  return (
    <section className="border-t border-border/50 py-section">
      <div className="mx-auto max-w-6xl px-gutter">
        <div className="grid gap-6 sm:grid-cols-3">
          {BENEFITS.map(({ key, icon: Icon, color }, index) => (
            <BlurFade key={key} inView delay={0.08 * index}>
              <MagicCard className="rounded-2xl p-card shadow-sm" gradientOpacity={0.08}>
                <div className="flex flex-col gap-4">
                  <div
                    className={`inline-flex h-12 w-12 items-center justify-center rounded-lg bg-gradient-to-br ${color} text-white shadow-lg`}
                  >
                    <Icon className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold">{t(`${key}.title`)}</h3>
                    <p className="mt-2 max-w-prose text-sm text-muted-foreground">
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
