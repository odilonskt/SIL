"use client";

import { TrendingUp, Link2, Mouse, Zap } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalytics } from "@/hooks/useAnalytics";

/** Métricas principais, lidas do AnalyticsProvider. */
export function RealTimeStats() {
  const t = useTranslations("Dashboard");
  const locale = useLocale();
  const { stats, isLoading, error, refetch } = useAnalytics();

  let live = t("liveLoaded");
  if (error) {
    live = t("liveError");
  } else if (isLoading || !stats) {
    live = t("liveLoading");
  }

  let body;
  if (error) {
    body = (
      <LoadError
        message={t("statsErrorTitle")}
        onRetry={() => void refetch()}
        retryLabel={t("retry")}
      />
    );
  } else if (isLoading || !stats) {
    body = (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="pb-3">
              <Skeleton className="h-5 w-24" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-9 w-16" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  } else {
    const metrics = [
      { key: "links", label: t("linksGenerated"), value: stats.totalLinks, icon: Link2 },
      { key: "clicks", label: t("totalClicks"), value: stats.totalClicks, icon: Mouse },
      { key: "campaigns", label: t("campaigns"), value: stats.totalCampaigns, icon: Zap },
      {
        key: "active",
        label: t("activeCampaigns"),
        value: stats.activeCampaigns,
        icon: TrendingUp,
      },
    ];
    body = (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {metrics.map(({ key, label, value, icon: Icon }) => (
          <Card key={key}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium">{label}</CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
            </CardHeader>

            <CardContent className="space-y-2">
              <div className="text-3xl font-semibold">{value.toLocaleString(locale)}</div>

              {key === "active" && stats.totalCampaigns > 0 && (
                <p className="text-xs text-muted-foreground">
                  {t("activePercent", {
                    value: ((stats.activeCampaigns / stats.totalCampaigns) * 100).toFixed(0),
                  })}
                </p>
              )}

              {key === "clicks" && stats.totalLinks > 0 && (
                <p className="text-xs text-muted-foreground">
                  {t("clicksPerLink", { value: (stats.totalClicks / stats.totalLinks).toFixed(1) })}
                </p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div>
      <LiveRegion>{live}</LiveRegion>
      {body}
    </div>
  );
}
