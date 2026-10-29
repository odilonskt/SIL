import { ArrowRight, Link2 } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export async function HeroSection() {
  const t = await getTranslations("Hero");

  return (
    <section className="py-section">
      <div className="mx-auto max-w-4xl px-gutter text-center">
        <div className="mx-auto mb-8 inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 text-sm text-muted-foreground">
          <Link2 className="h-4 w-4" aria-hidden="true" />
          {t("eyebrow")}
        </div>

        <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
          {t("titleStart")} {t("titleHighlight")}
        </h1>

        <p className="mx-auto mt-6 max-w-prose text-balance text-lg text-muted-foreground">
          {t("description")}
        </p>

        <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
          <Link href="/register" className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}>
            {t("ctaPrimary")}
            <ArrowRight className="ms-2 h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
          </Link>
          <Link
            href="/login"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full sm:w-auto")}
          >
            {t("ctaSecondary")}
          </Link>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          {t("noCardRequired")} • {t("freeForever")}
        </p>
      </div>
    </section>
  );
}
