import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { BotsAdminPage } from "@/components/bots/bots-admin-page";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("bots")} | SIL`,
    description: tDesc("bots"),
  };
}

export default async function BotsPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("bots")}>
      <BotsAdminPage />
    </DashboardShell>
  );
}
