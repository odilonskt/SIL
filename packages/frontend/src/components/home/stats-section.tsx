import { getTranslations } from "next-intl/server";

import { BlurFade } from "@/components/magicui/blur-fade";

export async function StatsSection() {
  const t = await getTranslations("Stats");

  const stats = [
    {
      key: "links",
      value: "50K+",
      label: t("linksGenerated"),
    },
    {
      key: "clicks",
      value: "2.5M+",
      label: t("trackedClicks"),
    },
    {
      key: "users",
      value: "5K+",
      label: t("activeUsers"),
    },
    {
      key: "uptime",
      value: "99.9%",
      label: t("uptime"),
    },
  ];

  return (
    <section className="border-t border-b border-border/50 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map(({ key, value, label }, index) => (
            <BlurFade key={key} inView delay={0.08 * index}>
              <div className="text-center">
                <div className="text-3xl font-bold tracking-tight sm:text-4xl">
                  {value}
                </div>
                <p className="mt-2 text-sm text-muted-foreground">{label}</p>
              </div>
            </BlurFade>
          ))}
        </div>
      </div>
    </section>
  );
}
