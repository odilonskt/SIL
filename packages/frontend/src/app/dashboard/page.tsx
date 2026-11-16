import { getTranslations } from "next-intl/server";

("use client");

import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

import { useAuth } from "@/components/auth/auth-provider";
import { AutomationSummary } from "@/components/dashboard/automation-summary";
import { CategoryBreakdown } from "@/components/dashboard/category-breakdown";
import { MarketplaceBreakdown } from "@/components/dashboard/marketplace-breakdown";
import { RealTimeStats } from "@/components/dashboard/real-time-stats";
import { TopProducts } from "@/components/dashboard/top-products";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ActivityFeed } from "@/components/profile/activity-feed";
import { AnalyticsProvider } from "@/hooks/analytics-provider";

/** Visão geral: no máximo 6 blocos, um Card cada, sem animação de entrada em dados. */
export default async function DashboardPage() {
  const t = await getTranslations("PageTitles");
  const { user } = useAuth();
  const firstName = user?.name?.trim().split(" ")[0];
  const today = format(new Date(), "EEEE, d 'de' MMMM", { locale: ptBR });

  return (
    <DashboardShell title={t("dashboard")}>
      <div className="mb-8">
        <p className="text-sm font-medium capitalize text-muted-foreground">{today}</p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
          {firstName ? `Olá, ${firstName}` : "Visão geral"}
        </h2>
        <p className="mt-2 text-muted-foreground">Analytics de afiliado em tempo real</p>
      </div>

      <div className="space-y-6">
        <AnalyticsProvider>
          <RealTimeStats />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <MarketplaceBreakdown />
            </div>
            <TopProducts />
          </div>

          <CategoryBreakdown />
        </AnalyticsProvider>

        <AutomationSummary />

        <ActivityFeed />
      </div>
    </DashboardShell>
  );
}
