"use client";

import { TrendingUp, Link2, Mouse, Zap, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalytics } from "@/hooks/useAnalytics";

import { CARD, CARD_CONTENT, CARD_HEADER, STAT_GRID } from "./card-styles";

// Cores vivas dos tokens de gráfico: o ícone leva cor, o número segue em foreground.
const TONE = {
  "chart-1": "bg-chart-1/15 text-chart-1",
  "chart-2": "bg-chart-2/15 text-chart-2",
  "chart-3": "bg-chart-3/15 text-chart-3",
  "chart-4": "bg-chart-4/15 text-chart-4",
} as const;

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
      <div className={STAT_GRID}>
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className={`${CARD} neu-panel`}>
            <CardHeader className={CARD_HEADER}>
              <Skeleton className="h-5 w-24" />
            </CardHeader>
            <CardContent className={CARD_CONTENT}>
              <Skeleton className="h-8 w-16" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  } else {
    const metrics: {
      key: string;
      label: string;
      value: number;
      icon: LucideIcon;
      tone: keyof typeof TONE;
    }[] = [
      {
        key: "links",
        label: t("linksGenerated"),
        value: stats.totalLinks,
        icon: Link2,
        tone: "chart-1",
      },
      {
        key: "clicks",
        label: t("totalClicks"),
        value: stats.totalClicks,
        icon: Mouse,
        tone: "chart-2",
      },
      {
        key: "campaigns",
        label: t("campaigns"),
        value: stats.totalCampaigns,
        icon: Zap,
        tone: "chart-4",
      },
      {
        key: "active",
        label: t("activeCampaigns"),
        value: stats.activeCampaigns,
        icon: TrendingUp,
        tone: "chart-3",
      },
    ];
    body = (
      <div className={STAT_GRID}>
        {metrics.map(({ key, label, value, icon: Icon, tone }) => (
          <Card
            key={key}
            className={`${CARD} ${key === "clicks" ? "border-transparent bg-primary text-primary-foreground" : "neu-panel transition-colors duration-150 ease-out hover:border-primary motion-reduce:transition-none"}`}
          >
            <CardHeader className={CARD_HEADER}>
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium">{label}</CardTitle>
                <span
                  className={`rounded-md p-2 ${key === "clicks" ? "text-primary-foreground" : TONE[tone]}`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
            </CardHeader>

            <CardContent className={`${CARD_CONTENT} space-y-1`}>
              <div className="text-3xl font-semibold tracking-tight sm:text-4xl">
                {value.toLocaleString(locale)}
              </div>

              {key === "active" && stats.totalCampaigns > 0 && (
                <p className="text-xs text-muted-foreground">
                  {t("activePercent", {
                    value: ((stats.activeCampaigns / stats.totalCampaigns) * 100).toFixed(0),
                  })}
                </p>
              )}

              {key === "clicks" && stats.totalLinks > 0 && (
                <p className="text-xs text-primary-foreground">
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
