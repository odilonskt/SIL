"use client";

import { useLocale, useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { AutomationSummary } from "@/components/dashboard/automation-summary";
import { BotsCard } from "@/components/dashboard/bots-card";
import { MarketplaceBreakdown } from "@/components/dashboard/marketplace-breakdown";
import { OnboardingChecklist } from "@/components/dashboard/onboarding-checklist";
import { PlanCard } from "@/components/dashboard/plan-card";
import { RealTimeStats } from "@/components/dashboard/real-time-stats";
import { RefreshButton } from "@/components/dashboard/refresh-button";
import { TopProducts } from "@/components/dashboard/top-products";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { AnalyticsProvider } from "@/hooks/analytics-provider";

/**
 * Visão geral: no máximo 6 blocos (métricas, plano, bots, marketplace, top produtos, automação), um Card cada.
 * Acima deles, os primeiros passos até a pessoa ocultar (usa os mesmos números, sem chamada nova).
 */
export default function DashboardPage() {
  const t = useTranslations("PageTitles");
  const tHome = useTranslations("DashboardHome");
  const locale = useLocale();
  const { user } = useAuth();
  const firstName = user?.name?.trim().split(" ")[0];
  const today = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  return (
    <DashboardShell title={t("dashboard")}>
      <AnalyticsProvider>
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              {today.charAt(0).toLocaleUpperCase(locale) + today.slice(1)}
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-foreground">
              {firstName ? tHome("greeting", { name: firstName }) : tHome("overview")}
            </h2>
            <p className="mt-2 max-w-prose text-muted-foreground">{tHome("subtitle")}</p>
          </div>
          <RefreshButton />
        </div>

        <div className="space-y-6">
          <OnboardingChecklist />

          <RealTimeStats />

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <PlanCard />
            <BotsCard />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <MarketplaceBreakdown />
            </div>
            <TopProducts />
          </div>

          <AutomationSummary />
        </div>
      </AnalyticsProvider>
    </DashboardShell>
  );
}
