import { Suspense } from "react";

import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AutomationsPage } from "@/components/automations/automations-page";
import { AutomationsTabs } from "@/components/automations/automations-tabs";
import { CampaignTimeline } from "@/components/automations/campaign-timeline";
import { DynamicDashboard } from "@/components/automations/dynamic-dashboard";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { AutomationsSkeleton } from "@/components/skeletons/page-skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("automations")} | SIL`,
    description: tDesc("automations"),
  };
}

export default async function AutomationsRoutePage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("automations")}>
      <Suspense fallback={<AutomationsSkeleton />}>
        <AutomationsTabs>
          <TabsList className="grid w-full max-w-2xl grid-cols-3 lg:w-auto">
            <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
            <TabsTrigger value="timeline">Timeline</TabsTrigger>
            <TabsTrigger value="campaigns">Campanhas</TabsTrigger>
          </TabsList>

          <TabsContent value="dashboard" className="space-y-6">
            <Suspense fallback={<Skeleton className="h-96 rounded-lg" />}>
              <DynamicDashboard />
            </Suspense>
          </TabsContent>

          <TabsContent value="timeline" className="space-y-6">
            <Suspense fallback={<Skeleton className="h-96 rounded-lg" />}>
              <CampaignTimeline />
            </Suspense>
          </TabsContent>

          <TabsContent value="campaigns" className="space-y-6">
            <Suspense fallback={<Skeleton className="h-96 rounded-lg" />}>
              <AutomationsPage />
            </Suspense>
          </TabsContent>
        </AutomationsTabs>
      </Suspense>
    </DashboardShell>
  );
}
