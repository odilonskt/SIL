import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ReportsPage } from "@/components/reports/reports-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  return {
    title: `${t("reports")} | SIL`,
    description: "Acompanhe o desempenho dos seus links de afiliado e da plataforma",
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
