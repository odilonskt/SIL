"use client";

import { useLocale, useTranslations } from "next-intl";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalytics } from "@/hooks/useAnalytics";

import { CARD, CARD_CONTENT, CARD_HEADER } from "./card-styles";

/** Produtos mais clicados (nome vem do backend; a API não filtra por período). */
export function TopProducts() {
  const t = useTranslations("Dashboard");
  const locale = useLocale();
  const { topProducts, isLoading, topProductsError: error, refetch } = useAnalytics();

  const isEmpty = !error && !isLoading && (!topProducts || topProducts.length === 0);
  let live = t("liveLoaded");
  if (error) {
    live = t("liveError");
  } else if (isLoading) {
    live = t("liveLoading");
  } else if (isEmpty) {
    live = t("liveEmpty");
  }
  const total = (topProducts ?? []).reduce((acc, p) => acc + p.clickCount, 0);

  let body;
  if (error) {
    body = (
      <LoadError message={t("loadError")} onRetry={() => void refetch()} retryLabel={t("retry")} />
    );
  } else if (isLoading) {
    body = (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    );
  } else if (isEmpty) {
    body = <p className="text-sm text-muted-foreground">{t("topProductsEmptyHint")}</p>;
  } else {
    body = (
      <ol className="space-y-2">
        {(topProducts ?? []).map((product, idx) => (
          <li
            key={product.productId}
            className="flex items-center justify-between rounded-md bg-muted p-4"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-background text-sm font-medium text-foreground">
                {idx + 1}
              </span>
              <p className="min-w-0 flex-1 truncate text-sm font-medium" title={product.name}>
                {product.name}
              </p>
            </div>
            <div className="shrink-0 ps-3 text-end">
              <span className="text-sm font-semibold">
                {product.clickCount.toLocaleString(locale)}
              </span>
              <p className="text-xs text-muted-foreground">
                {total > 0 ? ((product.clickCount / total) * 100).toFixed(1) : "0.0"}%
              </p>
            </div>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <Card className={CARD}>
      <CardHeader className={CARD_HEADER}>
        <CardTitle>{t("topProductsTitle")}</CardTitle>
        <CardDescription>
          {isEmpty ? t("topProductsEmptyTitle") : t("topProductsSubtitle")}
        </CardDescription>
      </CardHeader>
      <CardContent className={CARD_CONTENT}>
        <LiveRegion>{live}</LiveRegion>
        {body}
      </CardContent>
    </Card>
  );
}
