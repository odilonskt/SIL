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
        <div className="space-y-4">
          {(topProducts ?? []).map((product, idx) => (
            <div
              key={product.productId}
              className="flex items-center justify-between rounded-lg bg-muted p-3"
            >
              <div className="flex items-center gap-3 flex-1">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-background text-sm font-medium text-foreground">
                  {idx + 1}
                </div>
                <p className="min-w-0 flex-1 truncate text-sm font-medium" title={product.name}>
                  {product.name}
                </p>
              </div>
              <div className="text-end">
                <span className="text-sm font-semibold">
                  {product.clickCount.toLocaleString(locale)}
                </span>
                <p className="text-xs text-muted-foreground">
                  {((product.clickCount / total) * 100).toFixed(1)}%
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 space-y-3">
          <h4 className="text-sm font-semibold">{t("topProductsDistribution")}</h4>
          {(topProducts ?? []).slice(0, 5).map((product) => {
            const percentage = ((product.clickCount / total) * 100).toFixed(0);
            return (
              <div key={product.productId}>
                <div className="flex justify-between mb-1">
                  <span className="text-xs text-muted-foreground">{product.name}</span>
                  <span className="text-xs font-medium">{percentage}%</span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-primary" style={{ width: `${percentage}%` }} />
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
