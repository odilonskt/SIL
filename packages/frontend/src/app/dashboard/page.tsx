"use client";

import { Suspense, useCallback } from "react";

import { PenSquare } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { AccountNumbers } from "@/components/dashboard/account-numbers";
import { AutomationSummary } from "@/components/dashboard/automation-summary";
import { BotsCard } from "@/components/dashboard/bots-card";
import { CampaignsOverview } from "@/components/dashboard/campaigns-overview";
import { ChannelsCard } from "@/components/dashboard/channels-card";
import { ClicksWeek } from "@/components/dashboard/clicks-week";
import { GettingStarted, NextStep, useGuide } from "@/components/dashboard/getting-started";
import { MarketplaceBreakdown } from "@/components/dashboard/marketplace-breakdown";
import { PeriodFilter, parseDays } from "@/components/dashboard/period-filter";
import { PlanCard } from "@/components/dashboard/plan-card";
import { QuickActions } from "@/components/dashboard/quick-actions";
import { RealTimeStats } from "@/components/dashboard/real-time-stats";
import { RefreshButton } from "@/components/dashboard/refresh-button";
import { SECTION_IDS, SectionNav } from "@/components/dashboard/section-nav";
import { TopProducts } from "@/components/dashboard/top-products";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { buttonVariants } from "@/components/ui/button";
import { AnalyticsProvider } from "@/hooks/analytics-provider";
import type { AnalyticsDays } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Cada bloco ancora um atalho da barra de seções; `scroll-mt-16` evita que pare atrás dela. */
const SECTION = "scroll-mt-16";

/**
 * Visão geral: primeiro o resumo da conta (cliques, números, campanhas, canais); depois os blocos por período.
 * O período (?days=7|30|90) fica na URL, para sobreviver ao recarregar e poder ser compartilhado.
 */
function DashboardContent() {
  const tHome = useTranslations("DashboardHome");
  const locale = useLocale();
  const { user } = useAuth();
  const guide = useGuide();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const days = parseDays(searchParams.get("days"));

  const changeDays = useCallback(
    (next: AnalyticsDays | undefined) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next) {
        params.set("days", String(next));
      } else {
        params.delete("days");
      }
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const firstName = user?.name?.trim().split(" ")[0];
  const today = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  return (
    <AnalyticsProvider days={days}>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-medium text-muted-foreground">
            {today.charAt(0).toLocaleUpperCase(locale) + today.slice(1)}
          </p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight text-foreground">
            {firstName ? tHome("greeting", { name: firstName }) : tHome("overview")}
          </h2>
          <p className="mt-2 max-w-prose text-muted-foreground">{tHome("subtitle")}</p>
        </div>
        <Link href="/compose" className={cn(buttonVariants(), "min-h-11 self-start lg:self-auto")}>
          <PenSquare aria-hidden="true" className="me-2 size-4" />
          {tHome("quickCompose")}
        </Link>
      </div>

      <div className="mb-8 space-y-6">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-6 lg:col-span-2">
            <ClicksWeek />
            <AccountNumbers />
            <CampaignsOverview />
          </div>
          <div className="min-w-0 space-y-6">
            <GettingStarted guide={guide} />
            <ChannelsCard />
          </div>
        </div>
        <NextStep guide={guide} />
      </div>

      {/* O período vale só para os blocos daqui para baixo. */}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
        <PeriodFilter value={days} onChange={changeDays} />
        <RefreshButton />
      </div>
      <QuickActions />
      <SectionNav />

      <div className="space-y-6">
        <section id={SECTION_IDS.metrics} className={SECTION}>
          <RealTimeStats />
        </section>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-6 lg:col-span-2">
            <section id={SECTION_IDS.marketplaces} className={SECTION}>
              <MarketplaceBreakdown />
            </section>
            <section id={SECTION_IDS.topProducts} className={SECTION}>
              <TopProducts />
            </section>
            <section id={SECTION_IDS.automation} className={SECTION}>
              <AutomationSummary />
            </section>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-1">
            <section id={SECTION_IDS.plan} className={SECTION}>
              <PlanCard />
            </section>
            <section id={SECTION_IDS.bots} className={SECTION}>
              <BotsCard />
            </section>
          </div>
        </div>
      </div>
    </AnalyticsProvider>
  );
}

export default function DashboardPage() {
  const t = useTranslations("PageTitles");
  return (
    <DashboardShell title={t("dashboard")}>
      {/* useSearchParams exige Suspense; sem ele a rota inteira deixa de ser pré-renderizada. */}
      <Suspense>
        <DashboardContent />
      </Suspense>
    </DashboardShell>
  );
}
