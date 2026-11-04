import { useContext } from "react";

import { AnalyticsContext } from "@/hooks/analytics-provider";

export type { ClicksByMarketplace, TopProduct, UserStats } from "@/lib/api";

/** Lê os dados do único AnalyticsProvider (GET /analytics/stats, /clicks-by-marketplace, /top-products). */
export function useAnalytics() {
  const ctx = useContext(AnalyticsContext);
  if (!ctx) {
    throw new Error("useAnalytics deve ser usado dentro de <AnalyticsProvider>");
  }
  return ctx;
}
