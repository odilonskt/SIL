"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalytics } from "@/hooks/useAnalytics";

import { CARD, CARD_CONTENT, CARD_HEADER } from "./card-styles";

/**
 * Gráfico de cliques por marketplace
 * Mostra a performance de cada marketplace
 */
export function MarketplaceBreakdown() {
  const t = useTranslations("Dashboard");
  const tHome = useTranslations("DashboardHome");
  const locale = useLocale();
  const { clicksByMarketplace, isLoading, clicksError: error, refetch } = useAnalytics();

  const isEmpty =
    !error && !isLoading && (!clicksByMarketplace || clicksByMarketplace.length === 0);
  let live = t("liveLoaded");
  if (error) {
    live = t("liveError");
  } else if (isLoading) {
    live = t("liveLoading");
  } else if (isEmpty) {
    live = t("liveEmpty");
  }

  if (error || isLoading || isEmpty) {
    let body;
    if (error) {
      body = (
        <LoadError
          message={t("loadError")}
          onRetry={() => void refetch()}
          retryLabel={t("retry")}
        />
      );
    } else if (isLoading) {
      body = <Skeleton className="h-48 w-full" />;
    } else {
      body = (
        <div className="flex flex-col items-start gap-4">
          <p className="text-sm text-muted-foreground">{t("marketplaceEmptyHint")}</p>
          <Link
            href="/affiliate-links"
            className={`${buttonVariants({ variant: "outline" })} w-full sm:w-auto`}
          >
            {tHome("firstLink")}
          </Link>
        </div>
      );
    }
    return (
      <Card className={CARD}>
        <CardHeader className={CARD_HEADER}>
          <CardTitle>{t("marketplaceTitle")}</CardTitle>
          <CardDescription>
            {isEmpty ? t("marketplaceEmptyTitle") : t("marketplaceSubtitle")}
          </CardDescription>
        </CardHeader>
        <CardContent className={CARD_CONTENT}>
          <LiveRegion>{live}</LiveRegion>
          {body}
        </CardContent>
      </Card>
    );
  }

  const data = (clicksByMarketplace ?? [])
    .toSorted((a, b) => b.clickCount - a.clickCount)
    .map((item) => ({
      marketplace: item.marketplace || t("marketplaceUnknown"),
      cliques: item.clickCount,
    }));

  return (
    <Card className={CARD}>
      <CardHeader className={CARD_HEADER}>
        <CardTitle>{t("marketplaceTitle")}</CardTitle>
        <CardDescription>{t("marketplaceSubtitle")}</CardDescription>
      </CardHeader>

      <CardContent className={CARD_CONTENT}>
        <LiveRegion>{live}</LiveRegion>
        {/* O gráfico é decorativo para leitor de tela: a lista abaixo traz os mesmos números. */}
        <div aria-hidden="true">
          <ResponsiveContainer width="100%" height={192}>
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--muted)" />
              <XAxis dataKey="marketplace" tick={{ fontSize: 12 }} interval="preserveStartEnd" />
              <YAxis width={40} allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "var(--background)",
                  border: "1px solid var(--border)",
                  borderRadius: "8px",
                }}
                formatter={(value) => [value, t("clicksLabel")]}
              />
              <Bar dataKey="cliques" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Tabela de detalhes */}
        <div className="mt-4 space-y-2">
          <h3 className="text-sm font-medium">{t("marketplaceSummary")}</h3>
          <ul className="space-y-2">
            {data.map((item) => {
              const total = data.reduce((acc, d) => acc + d.cliques, 0);
              const percentage = total > 0 ? ((item.cliques / total) * 100).toFixed(1) : "0.0";

              return (
                <li key={item.marketplace} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {item.marketplace}
                  </span>
                  <div className="text-end">
                    <div className="text-sm font-semibold">
                      {item.cliques.toLocaleString(locale)}
                    </div>
                    <div className="text-xs text-muted-foreground">{percentage}%</div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}
