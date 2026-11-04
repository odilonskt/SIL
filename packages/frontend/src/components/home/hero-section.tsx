import { ArrowRight, Link2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { OfferShowcaseCard } from "@/components/products/offer-showcase-card";
import { buttonVariants } from "@/components/ui/button";
import { ScrollCarousel } from "@/components/ui/scroll-carousel";
import { cn } from "@/lib/utils";

import { SHOWCASE_OFFERS } from "./showcase-offers";

// Camadas da pilha (md+), de trás para a frente; só a da frente é interativa. Rotação e deslocamento estáticos.
const STACK_LAYERS = [
  "translate-x-6 translate-y-6 rotate-6",
  "-translate-x-3 translate-y-3 -rotate-3",
  "rotate-1",
] as const;

export async function HeroSection() {
  const t = await getTranslations("Hero");
  const show = await getTranslations("Showcase");
  const nav = await getTranslations("Nav");
  const guarantees = ["official", "noCard", "metrics"] as const;
  const stack = SHOWCASE_OFFERS.slice(0, STACK_LAYERS.length).toReversed();

  return (
    <section className="py-section">
      <div className="mx-auto max-w-6xl px-gutter">
        <div className="grid items-center gap-12 md:grid-cols-2">
          <div className="text-center md:text-start">
            <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 text-sm text-muted-foreground">
              <Link2 className="h-4 w-4" aria-hidden="true" />
              {t("eyebrow")}
            </div>

            <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
              {t("titleStart")} {t("titleHighlight")}
            </h1>

            <p className="mt-6 max-w-prose text-balance text-lg text-muted-foreground mx-auto md:mx-0">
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
          </div>

          <div>
            <div className="md:hidden">
              <ScrollCarousel
                label={show("carouselLabel")}
                prevLabel={show("prev")}
                nextLabel={show("next")}
              >
                {SHOWCASE_OFFERS.map((offer) => (
                  <OfferShowcaseCard key={offer.id} offer={offer} />
                ))}
              </ScrollCarousel>
            </div>
            <ul
              aria-label={show("carouselLabel")}
              className="hidden justify-items-center pb-8 md:grid"
            >
              {stack.map((offer, i) => (
                <OfferShowcaseCard
                  key={offer.id}
                  offer={offer}
                  decorative={i < stack.length - 1}
                  className={cn("col-start-1 row-start-1", STACK_LAYERS[i])}
                />
              ))}
            </ul>
            <p className="mt-2 text-center text-sm text-muted-foreground">{show("disclaimer")}</p>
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
