"use client";

import { ArrowRight, Check, Flame } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { discountPct, type ShowcaseOffer } from "@/components/home/showcase-offers";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const CHANCE_DOT = {
  high: "bg-chart-2",
  mid: "bg-chart-4",
  low: "bg-destructive",
} as const;

/**
 * Card ilustrativo de produto. O preço é de EXEMPLO: só aparece aqui, com o selo "Exemplo" e o aviso de
 * valores ilustrativos sempre visíveis, e é formatado em runtime a partir de centavos (sem literal).
 */
export function OfferShowcaseArticle({ offer }: Readonly<{ offer: ShowcaseOffer }>) {
  const t = useTranslations("Showcase");
  const locale = useLocale();
  const money = (cents: number) =>
    new Intl.NumberFormat(locale, { style: "currency", currency: "BRL" }).format(cents / 100);
  const name = t(`offers.${offer.id}`);
  const { price } = offer;

  return (
    <article
      aria-label={`${t("example")}: ${name}`}
      className={cn(
        "relative flex h-full flex-col gap-2 overflow-hidden rounded-lg border bg-card p-3 pt-4 text-start",
        offer.trending ? "border-primary" : "border-border"
      )}
    >
      {/* Faixa na cor da marca: a cor aparece no topo, no chip e no botão (dados do marketplace). */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1"
        style={{ backgroundColor: offer.marketplace.color }}
      />
      <div className="flex items-center justify-between gap-2">
        <span
          className="inline-flex min-w-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs"
          style={{ backgroundColor: offer.marketplace.color, color: offer.marketplace.textColor }}
        >
          <span className="rounded-sm px-1" style={{ backgroundColor: "white" }}>
            <Image
              src={offer.marketplace.logo}
              alt={offer.marketplace.name}
              width={80}
              height={20}
              className="h-5 w-auto max-w-[5rem] object-contain"
            />
          </span>
          <span className="truncate">{offer.marketplace.name}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-xs text-chart-2">
          <Check className="h-3 w-3" aria-hidden="true" />
          {t(`salesTier.${offer.salesTier}`)}
        </span>
      </div>

      <div className="relative h-[150px] shrink-0 rounded-xl bg-muted sm:h-[170px]">
        <Image
          src={offer.image}
          alt=""
          fill
          sizes="(min-width: 640px) 336px, 320px"
          className="object-contain p-2"
        />
        <span className="absolute bottom-2 start-2 rounded-full border border-border bg-card px-2 py-0.5 text-xs text-muted-foreground">
          {t("example")}
        </span>
        {offer.trending && (
          <span className="absolute end-2 top-2 inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-xs text-foreground">
            <Flame className="h-3 w-3 text-chart-1" aria-hidden="true" />
            {t("trending")}
          </span>
        )}
      </div>

      <div>
        <p className="truncate text-sm font-semibold">{name}</p>
        <p className="line-clamp-2 text-xs text-muted-foreground">{t(`offerDesc.${offer.id}`)}</p>
      </div>

      <div data-testid="example-price">
        <p className="text-xs text-muted-foreground line-through">
          <span className="sr-only">{t("originalPrice")}: </span>
          {money(price.originalCents)}
        </p>
        <p className="flex items-center gap-1 text-2xl font-semibold">
          <Flame className="h-5 w-5 text-chart-1" aria-hidden="true" />
          {money(price.currentCents)}
        </p>
        <p className="text-xs">{t("pixLine", { price: money(price.pixCents) })}</p>
        <p className="text-xs text-muted-foreground">
          {t("installmentsLine", {
            total: money(price.currentCents),
            n: price.installments,
            parcel: money(Math.round(price.currentCents / price.installments)),
          })}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-md bg-primary px-2 py-1 text-primary-foreground">
          {t("discountBadge", { pct: discountPct(price) })}
        </span>
        <span className="truncate rounded-md border border-dashed border-border px-2 py-1 text-muted-foreground">
          {offer.shortLink}
        </span>
      </div>

      <div className="mt-auto space-y-1">
        <p className="flex items-center gap-2 text-xs">
          {t("chanceLabel")}
          <span
            className={cn("h-2 w-2 rounded-full", CHANCE_DOT[offer.salesTier])}
            aria-hidden="true"
          />
          <span className="font-medium">{t(`chance.${offer.salesTier}`)}</span>
        </p>
        <p className="text-xs text-muted-foreground">{t("disclaimer")}</p>
      </div>

      <Link
        href="/register"
        className={cn(buttonVariants({ size: "sm" }), "w-full hover:opacity-90")}
        style={{ backgroundColor: offer.marketplace.color, color: offer.marketplace.textColor }}
      >
        {t("cta")}
        <ArrowRight className="ms-2 h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
      </Link>
    </article>
  );
}

/** Item de lista para grade ou rolagem (/products); a pilha do hero usa o artigo direto. */
export function OfferShowcaseCard({
  offer,
  className,
}: Readonly<{ offer: ShowcaseOffer; className?: string }>) {
  return (
    <li className={cn("w-72 shrink-0 snap-start sm:w-80", className)}>
      <OfferShowcaseArticle offer={offer} />
    </li>
  );
}
