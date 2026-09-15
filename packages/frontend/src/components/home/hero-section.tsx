import Link from "next/link";
import { ArrowRight, Link2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { LightRays } from "@/components/ui/light-rays";
import { cn } from "@/lib/utils";

export async function HeroSection() {
  const t = await getTranslations("Hero");

  return (
    <section className="relative overflow-hidden py-20 sm:py-28">
      <LightRays />
      <div className="relative z-10 mx-auto max-w-4xl px-4 text-center sm:px-6">
        <div className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 text-sm text-muted-foreground">
          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
          {t("eyebrow")}
        </div>

        <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-6xl">
          {t("titleStart")}{" "}
          <span className="bg-gradient-to-r from-primary to-primary/50 bg-clip-text text-transparent">
            {t("titleHighlight")}
          </span>
        </h1>

        <p className="mx-auto mt-6 max-w-2xl text-balance text-lg text-muted-foreground">
          {t("description")}
        </p>

        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href="/register"
            className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}
          >
            {t("ctaPrimary")}
            <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/login"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "w-full sm:w-auto",
            )}
          >
            {t("ctaSecondary")}
          </Link>
        </div>
      </div>
    </section>
  );
}
