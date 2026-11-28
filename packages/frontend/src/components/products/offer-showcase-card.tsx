"use client";

import { ArrowRight } from "lucide-react";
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
 * Card ilustrativo de produto, no estilo minimalista do shadcn: borda fina, sem faixas nem chips coloridos.
 * O preço é de EXEMPLO: só aparece aqui, com o selo "Exemplo" e o aviso de valores ilustrativos sempre
 * visíveis, e é formatado em runtime a partir de centavos (sem literal).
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
      className="relative flex h-full flex-col gap-4 overflow-hidden rounded-xl border border-border bg-card p-5 text-start transition-shadow duration-200 ease-out motion-safe:hover:shadow-md"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <span className="rounded-sm bg-white px-1">
            <Image
              src={offer.marketplace.logo}
              alt={offer.marketplace.name}
              width={80}
              height={20}
              className="h-4 w-auto max-w-[4rem] object-contain"
            />
          </span>
          <span className="truncate">{offer.marketplace.name}</span>
        </span>
        <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
          {t("example")}
        </span>
      </div>

      {/* Respiro no topo: a imagem não encosta na borda do bloco. */}
      <div className="relative mt-1 h-[150px] shrink-0 rounded-md bg-muted/40 sm:h-[170px]">
        <Image
          src={offer.image}
          alt=""
          fill
          sizes="(min-width: 640px) 336px, 320px"
          className="object-contain px-4 pb-3 pt-7"
        />
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <p className="truncate text-sm font-medium">{name}</p>
          {offer.trending && (
            <span className="shrink-0 text-xs font-medium text-primary">{t("trending")}</span>
          )}
        </div>
        <p className="line-clamp-2 text-xs text-muted-foreground">{t(`offerDesc.${offer.id}`)}</p>
      </div>

      <div data-testid="example-price" className="space-y-0.5">
        <p className="text-xs text-muted-foreground line-through">
          <span className="sr-only">{t("originalPrice")}: </span>
          {money(price.originalCents)}
        </p>
        <div className="flex items-baseline gap-2">
          <p className="text-2xl font-semibold tracking-tight">{money(price.currentCents)}</p>
          <span className="text-xs font-medium text-primary">
            {t("discountBadge", { pct: discountPct(price) })}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {t("pixLine", { price: money(price.pixCents) })}
        </p>
        <p className="text-xs text-muted-foreground">
          {t("installmentsLine", {
            total: money(price.currentCents),
            n: price.installments,
            parcel: money(Math.round(price.currentCents / price.installments)),
          })}
        </p>
        <p className="truncate pt-1 text-xs text-muted-foreground">{offer.shortLink}</p>
      </div>

      <div className="mt-auto space-y-1 border-t border-border pt-3">
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>{t("chanceLabel")}</span>
          <span
            className={cn("h-2 w-2 rounded-full", CHANCE_DOT[offer.salesTier])}
            aria-hidden="true"
          />
          <span className="font-medium text-foreground">{t(`chance.${offer.salesTier}`)}</span>
          <span aria-hidden="true">·</span>
          <span>{t(`salesTier.${offer.salesTier}`)}</span>
        </p>
        <p className="text-xs text-muted-foreground">{t("disclaimer")}</p>
      </div>

      <Link href="/register" className={cn(buttonVariants({ size: "default" }), "min-h-11 w-full")}>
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
