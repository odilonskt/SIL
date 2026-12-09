import { ArrowRight, Link2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { BrandLogo } from "@/components/brand/brand-logo";
import { OfferShowcaseArticle } from "@/components/products/offer-showcase-card";
import { buttonVariants } from "@/components/ui/button";
import { OfferStack } from "@/components/ui/offer-stack";
import { cn } from "@/lib/utils";

import { SHOWCASE_OFFERS } from "./showcase-offers";

// Texto à esquerda e pilha de cards de exemplo à direita (md+); no mobile, uma coluna. overflow-x-clip:
// as cartas de trás deslocam alguns pixels para fora da coluna e não podem gerar rolagem horizontal.
export async function HeroSection() {
  const t = await getTranslations("Hero");
  const show = await getTranslations("Showcase");
  const nav = await getTranslations("Nav");
  const plans = await getTranslations("Plans");
  const guarantees = ["official", "noCard", "metrics"] as const;
  const items = SHOWCASE_OFFERS.map((offer) => ({
    id: offer.id,
    node: <OfferShowcaseArticle offer={offer} />,
  }));

  return (
    <section className="overflow-x-clip py-section gradient-primary-soft">
      <div className="mx-auto max-w-6xl px-gutter">
        <div className="grid grid-cols-1 items-center gap-12 md:grid-cols-2">
          <div className="text-center md:text-start">
            <div className="mb-6">
              <span className="glow-primary inline-flex rounded-2xl bg-primary p-3 text-primary-foreground">
                <BrandLogo variant="icon" iconClassName="h-8 w-8" />
              </span>
            </div>
            <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 text-sm text-muted-foreground">
              <Link2 className="h-4 w-4" aria-hidden="true" />
              {t("eyebrow")}
            </div>

            <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
              {t("titleStart")} {t("titleHighlight")}
            </h1>

            <p className="mx-auto mt-6 max-w-prose text-balance text-lg text-muted-foreground md:mx-0">
              {t("description")}
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row md:justify-start">
              <Link
                href="/register"
                className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}
              >
                {nav("ctaPrimary")}
                <ArrowRight className="ms-2 h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
              </Link>
              <Link
                href="/login"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "w-full sm:w-auto"
                )}
              >
                {t("ctaSecondary")}
              </Link>
            </div>
            <p className="mt-4 text-sm">
              <Link
                href="/#planos"
                className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
              >
                {plans("seeAll")}
              </Link>
            </p>
          </div>

          <div className="min-w-0">
            <OfferStack
              items={items}
              label={show("carouselLabel")}
              prevLabel={show("prev")}
              nextLabel={show("next")}
              pauseLabel={show("pauseMotion")}
            />
          </div>
        </div>

        <ul
          aria-label={t("guarantees.label")}
          className="mt-12 flex flex-col items-center justify-center gap-3 text-sm text-muted-foreground sm:flex-row sm:gap-8"
        >
          {guarantees.map((g) => (
            <li key={g} className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {t(`guarantees.${g}`)}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
