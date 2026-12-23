import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { MonitorPage } from "@/components/monitor/monitor-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("monitor")} | SIL`,
    description: tDesc("monitor"),
  };
}

export default async function MonitorRoutePage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("monitor")}>
      <MonitorPage />
    </DashboardShell>
  );
}
