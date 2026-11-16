import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ChannelAnalyticsView } from "@/components/analytics/channel-analytics-view";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("analytics")} | SIL`,
    description: tDesc("analytics"),
  };
}

export default async function AnalyticsRoutePage(): Promise<React.JSX.Element> {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("analytics")}>
      <ChannelAnalyticsView />
    </DashboardShell>
  );
}
