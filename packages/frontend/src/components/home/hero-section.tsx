import { ArrowRight, Link2 } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { BlurFade } from "@/components/magicui/blur-fade";
import { buttonVariants } from "@/components/ui/button";
import { LightRays } from "@/components/ui/light-rays";
import { cn } from "@/lib/utils";

export async function HeroSection() {
  const t = await getTranslations("Hero");

  return (
    <section className="relative overflow-hidden py-24 sm:py-36">
      <LightRays />
      <div className="relative z-10 mx-auto max-w-4xl px-4 text-center sm:px-6">
        <BlurFade inView delay={0}>
          <div className="mx-auto mb-8 inline-flex items-center gap-2 rounded-full border border-border bg-card/80 px-4 py-1.5 text-sm text-muted-foreground backdrop-blur">
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t("eyebrow")}
          </div>
        </BlurFade>

        <BlurFade inView delay={0.08}>
          <h1 className="text-balance text-5xl font-semibold tracking-tighter sm:text-7xl">
            {t("titleStart")}{" "}
            <span className="bg-gradient-to-r from-primary to-primary/50 bg-clip-text text-transparent">
              {t("titleHighlight")}
            </span>
          </h1>
        </BlurFade>

        <BlurFade inView delay={0.16}>
          <p className="mx-auto mt-6 max-w-2xl text-balance text-lg font-normal text-muted-foreground sm:text-xl">
            {t("description")}
          </p>
        </BlurFade>

        <BlurFade inView delay={0.24}>
          <div className="mt-11 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/register"
              className={cn(
                buttonVariants({ size: "lg" }),
                "group w-full sm:w-auto shadow-lg hover:shadow-xl"
              )}
            >
              {t("ctaPrimary")}
              <ArrowRight
                className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-1"
                aria-hidden="true"
              />
            </Link>
            <Link
              href="/login"
              className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full sm:w-auto")}
            >
              {t("ctaSecondary")}
            </Link>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            {t("noCardRequired")} • {t("freeForever")}
          </p>
        </BlurFade>
      </div>
    </section>
  );
}
