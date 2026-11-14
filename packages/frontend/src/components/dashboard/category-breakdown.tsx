"use client";

import { useEffect, useState } from "react";

import { useLocale, useTranslations } from "next-intl";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getClicksByCategory, type ClicksByCategory } from "@/lib/api";

type State =
  { status: "loading" } | { status: "error" } | { status: "ready"; rows: ClicksByCategory[] };

/**
 * Cliques por categoria do produto (só dados do próprio usuário, vindos de /analytics/clicks-by-category).
 * Busca própria: não entra no polling do AnalyticsProvider.
 */
export function CategoryBreakdown(): React.JSX.Element {
  const t = useTranslations("Dashboard");
  const locale = useLocale();
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  // O setState só roda dentro do callback assíncrono; o "carregando" do retry é posto no clique.
  useEffect(() => {
    let cancelled = false;
    getClicksByCategory()
      .then((data) => {
        if (!cancelled) {
          setState({ status: "ready", rows: data });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setState({ status: "error" });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = (): void => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  };

  const rows = state.status === "ready" ? state.rows : [];
  const isEmpty = state.status === "ready" && rows.length === 0;
  const total = rows.reduce((acc, r) => acc + r.clickCount, 0);

  let live = t("liveLoaded");
  if (state.status === "error") {
    live = t("liveError");
  } else if (state.status === "loading") {
    live = t("liveLoading");
  } else if (isEmpty) {
    live = t("liveEmpty");
  }

  let body: React.JSX.Element;
  if (state.status === "error") {
    body = <LoadError message={t("loadError")} onRetry={retry} retryLabel={t("retry")} />;
  } else if (state.status === "loading") {
    body = <Skeleton className="h-40 w-full" />;
  } else if (isEmpty) {
    body = <p className="py-8 text-center text-muted-foreground">{t("categoryEmptyHint")}</p>;
  } else {
    body = (
      <ul className="space-y-4">
        {rows.map((row) => {
          const percentage = total > 0 ? (row.clickCount / total) * 100 : 0;
          return (
            <li key={row.categoryId} className="space-y-1">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">{row.category}</span>
                <span className="text-end text-sm">
                  <span className="font-semibold">{row.clickCount.toLocaleString(locale)}</span>{" "}
                  <span className="text-xs text-muted-foreground">
                    {t("clicksLabel")} · {percentage.toFixed(1)}%
                  </span>
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-muted" aria-hidden="true">
                <div className="h-2 rounded-full bg-primary" style={{ width: `${percentage}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("categoryTitle")}</CardTitle>
        <CardDescription>
          {isEmpty ? t("categoryEmptyTitle") : t("categorySubtitle")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <LiveRegion>{live}</LiveRegion>
        {body}
      </CardContent>
    </Card>
  );
}
