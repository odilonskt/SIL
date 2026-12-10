import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { BotsSubNav } from "@/components/bots/bots-subnav";
import { PlatformBotsPage } from "@/components/bots/platform-bots-page";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  return { title: `${t("bots")} | SIL` };
}

export default async function BotsTelegramPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("bots")}>
      <BotsSubNav />
      <PlatformBotsPage platform="TELEGRAM" />
    </DashboardShell>
  );
}
