import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { BotsAdminPage } from "@/components/bots/bots-admin-page";
import { BotsHub } from "@/components/bots/bots-hub";
import { BotsSubNav } from "@/components/bots/bots-subnav";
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
      <BotsSubNav />
      <div className="mx-auto max-w-5xl space-y-10">
        <BotsHub />
        <BotsAdminPage />
      </div>
    </DashboardShell>
  );
}
