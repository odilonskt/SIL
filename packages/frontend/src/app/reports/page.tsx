import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ReportsPage } from "@/components/reports/reports-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("reports")} | SIL`,
    description: tDesc("reports"),
  };
}

export default async function ReportsRoutePage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("reports")}>
      <ReportsPage />
    </DashboardShell>
  );
}
