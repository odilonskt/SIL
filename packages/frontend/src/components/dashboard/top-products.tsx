"use client";

import { useLocale, useTranslations } from "next-intl";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalytics } from "@/hooks/useAnalytics";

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
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  } else if (isEmpty) {
    body = (
      <div className="flex h-40 items-center justify-center">
        <p className="text-muted-foreground text-center">{t("topProductsEmptyHint")}</p>
      </div>
    );
  } else {
    body = (
      <>
        <ol className="space-y-3">
          {(topProducts ?? []).map((product, idx) => (
            <li
              key={product.productId}
              className="flex items-center justify-between gap-4 rounded-lg bg-muted p-4"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-background text-sm font-medium text-foreground"
                >
                  {idx + 1}
                </span>
                <p className="min-w-0 flex-1 truncate text-sm font-medium" title={product.name}>
                  <span className="sr-only">{`${idx + 1}º: `}</span>
                  {product.name}
                </p>
              </div>
              <div className="shrink-0 text-end">
                <p className="text-sm font-semibold tabular-nums">
                  {product.clickCount.toLocaleString(locale)}
                </p>
                <p className="text-xs tabular-nums text-muted-foreground">
                  {((product.clickCount / total) * 100).toFixed(1)}%
                </p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-8 space-y-4">
          <h4 className="text-sm font-semibold">{t("topProductsDistribution")}</h4>
          {(topProducts ?? []).slice(0, 5).map((product) => {
            const percentage = Math.round((product.clickCount / total) * 100);
            return (
              <div key={product.productId} className="space-y-2">
                <div className="flex justify-between gap-4">
                  <span className="min-w-0 truncate text-sm text-muted-foreground">
                    {product.name}
                  </span>
                  <span className="shrink-0 text-sm font-medium tabular-nums">{percentage}%</span>
                </div>
                <div
                  role="progressbar"
                  aria-label={product.name}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percentage}
                  className="h-2 overflow-hidden rounded-full bg-muted"
                >
                  <div
                    className="h-full bg-primary motion-safe:transition-[width] motion-safe:duration-500 motion-safe:ease-out"
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("topProductsTitle")}</CardTitle>
        <CardDescription>
          {isEmpty ? t("topProductsEmptyTitle") : t("topProductsSubtitle")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <LiveRegion>{live}</LiveRegion>
        {body}
      </CardContent>
    </Card>
  );
}
